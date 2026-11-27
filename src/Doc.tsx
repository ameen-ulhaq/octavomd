import { useEffect, useLayoutEffect, useRef } from "react";
import { openExternalUrl, openLocalFile } from "./platform";
import { renderMarkdown } from "./markdown";
import { readBytes } from "./fs";
import { MD_RE, resolveRel, isUri } from "./paths";
import type { T } from "./i18n";

export interface Heading { id: string; text: string; level: number }
export interface Tab { id: number; path: string | null; name: string; text: string }

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon" };
let mermaidSeq = 0;

interface Props {
  tab: Tab; theme: "light" | "dark" | "sepia"; t: T; find: string; findStep: { n: number; dir: number };
  scrollInit: number; onScroll: (y: number) => void;
  onHeadings: (h: Heading[]) => void; onNavigate: (path: string, hash?: string) => void;
  onFindCount: (n: number, i: number) => void;
}

function addCopyButton(pre: HTMLElement, t: T, lang: string) {
  const bar = document.createElement("div");
  bar.className = "code-bar";
  const l = document.createElement("span"); l.textContent = lang; bar.append(l);
  const b = document.createElement("button");
  b.type = "button"; b.textContent = t("copy"); b.className = "copy-btn";
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(pre.querySelector("code")?.textContent ?? ""); b.textContent = t("copied"); setTimeout(() => (b.textContent = t("copy")), 1200); } catch { /* ignore */ }
  });
  bar.append(b); pre.prepend(bar);
}

async function postProcess(root: HTMLElement, path: string | null, theme: string, t: T, alive: () => boolean): Promise<Heading[]> {
  // per-block direction so Urdu / Arabic / Hebrew paragraphs render RTL inside LTR documents
  root.querySelectorAll("p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,summary").forEach((el) => el.setAttribute("dir", "auto"));
  root.querySelectorAll("table").forEach((tb) => { const w = document.createElement("div"); w.className = "table-wrap"; tb.replaceWith(w); w.append(tb); });
  root.querySelectorAll("li > input[type=checkbox]").forEach((c) => { (c as HTMLInputElement).disabled = true; c.parentElement!.classList.add("task"); });

  // GitHub-style alerts
  root.querySelectorAll("blockquote").forEach((bq) => {
    const p = bq.querySelector(":scope > p"); if (!p) return;
    const m = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(p.textContent ?? "");
    if (!m) return;
    const kind = m[1].toLowerCase();
    const first = p.firstChild;
    if (first && first.nodeType === 3) first.nodeValue = first.nodeValue!.replace(/^\s*\[![A-Za-z]+\]\s*/, "");
    bq.classList.add("callout", "callout-" + kind);
    const title = document.createElement("div"); title.className = "callout-title"; title.textContent = m[1][0] + m[1].slice(1).toLowerCase();
    bq.prepend(title);
  });

  // code blocks / mermaid
  const mermaidBlocks: HTMLElement[] = [];
  root.querySelectorAll("pre").forEach((pre) => {
    const code = pre.querySelector("code"); if (!code) return;
    const lang = /language-([\w-]+)/.exec(code.className)?.[1] ?? "";
    if (lang === "mermaid") { mermaidBlocks.push(pre as HTMLElement); return; }
    addCopyButton(pre as HTMLElement, t, lang || "text");
  });
  if (mermaidBlocks.length) {
    const mermaid = (await import("mermaid")).default;
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: theme === "dark" ? "dark" : "default" });
    for (const pre of mermaidBlocks) {
      const src = pre.querySelector("code")!.textContent ?? "";
      const box = document.createElement("div"); box.className = "mermaid-box";
      try { const { svg } = await mermaid.render("mmd" + ++mermaidSeq, src); box.innerHTML = svg; }
      catch (e) { box.classList.add("mermaid-error"); box.textContent = String((e as Error).message ?? e).split("\n")[0]; }
      if (!alive()) return [];
      pre.replaceWith(box);
    }
  }

  // relative images -> blob URLs (works for local files, offline)
  if (path && !isUri(path)) {
    const imgs = [...root.querySelectorAll("img[src]")] as HTMLImageElement[];
    await Promise.all(imgs.map(async (img) => {
      const src = img.getAttribute("src")!;
      if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(src)) return;
      try {
        const p = resolveRel(path, src.split(/[?#]/)[0]);
        const ext = p.split(".").pop()!.toLowerCase();
        const bytes = await readBytes(p);
        img.src = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: MIME[ext] ?? "application/octet-stream" }));
      } catch { img.classList.add("img-missing"); }
    }));
  }
  // lazy zoom
  root.querySelectorAll("img").forEach((img) => { img.loading = "lazy"; img.decoding = "async"; });

  return [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => ({ id: h.id, text: h.textContent ?? "", level: +h.tagName[1] })).filter((h) => h.id);
}

export default function Doc(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLElement>(null);
  const first = useRef(true);
  const marks = useRef<HTMLElement[]>([]);
  const cur = useRef(0);

  const clearMarks = () => {
    art.current?.querySelectorAll("mark.find").forEach((m) => m.replaceWith(document.createTextNode(m.textContent ?? "")));
    art.current?.normalize(); marks.current = [];
  };
  const runFind = (q: string, jump = true) => {
    clearMarks();
    if (!q || !art.current) { p.onFindCount(0, 0); return; }
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const w = document.createTreeWalker(art.current, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest(".code-bar,svg,.katex-mathml") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    const nodes: Text[] = []; for (let n; (n = w.nextNode());) nodes.push(n as Text);
    for (const n of nodes) {
      const s = n.nodeValue ?? ""; re.lastIndex = 0; let m: RegExpExecArray | null, last = 0; let frag: DocumentFragment | null = null;
      while ((m = re.exec(s))) {
        frag ??= document.createDocumentFragment();
        frag.append(s.slice(last, m.index));
        const mk = document.createElement("mark"); mk.className = "find"; mk.textContent = m[0]; frag.append(mk); marks.current.push(mk);
        last = m.index + m[0].length; if (!m[0].length) re.lastIndex++;
      }
      if (frag) { frag.append(s.slice(last)); n.replaceWith(frag); }
    }
    cur.current = 0; mark(0, jump);
  };
  const mark = (i: number, jump = true) => {
    const ms = marks.current; if (!ms.length) { p.onFindCount(0, 0); return; }
    ms[cur.current]?.classList.remove("cur");
    cur.current = (i + ms.length) % ms.length;
    ms[cur.current].classList.add("cur"); if (jump) ms[cur.current].scrollIntoView({ block: "center" });
    p.onFindCount(ms.length, cur.current + 1);
  };

  // render
  useLayoutEffect(() => {
    let dead = false;
    (async () => {
      const top = box.current?.scrollTop ?? 0;
      const { html, meta } = await renderMarkdown(p.tab.text);
      if (dead || !art.current) return;
      art.current.innerHTML = html;
      if (meta) {
        const d = document.createElement("details"); d.className = "frontmatter";
        const s = document.createElement("summary"); s.textContent = meta.title || Object.keys(meta)[0]; d.append(s);
        const dl = document.createElement("dl");
        for (const [k, v] of Object.entries(meta)) { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; dl.append(dt, dd); }
        d.append(dl); art.current.prepend(d);
      }
      const heads = await postProcess(art.current, p.tab.path, p.theme, p.t, () => !dead);
      if (dead) return;
      p.onHeadings(heads);
      if (box.current) box.current.scrollTop = first.current ? p.scrollInit : top;
      first.current = false;
      runFind(p.find, false);
    })();
    return () => { dead = true; };
  }, [p.tab.text, p.theme === "dark", p.t]);

  useEffect(() => { runFind(p.find); }, [p.find]);
  useEffect(() => { if (p.findStep.n) mark(cur.current + p.findStep.dir); }, [p.findStep.n]);

  const onClick = async (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a[href]") as HTMLAnchorElement | null; if (!a) return;
    const href = a.getAttribute("href")!; e.preventDefault();
    if (href.startsWith("#")) { document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView(); return; }
    if (/^(https?:|mailto:|tel:)/i.test(href)) { try { await openExternalUrl(href); } catch { /* ignore */ } return; }
    if (!p.tab.path) return;
    const [rel, hash] = href.split("#");
    const target = resolveRel(p.tab.path, rel);
    if (MD_RE.test(target)) p.onNavigate(target, hash);
    else { try { await openLocalFile(target); } catch { /* ignore */ } }
  };

  return (
    <div className="doc-scroll" ref={box} onScroll={(e) => p.onScroll((e.target as HTMLElement).scrollTop)}>
      <article className="markdown-body" ref={art} onClick={onClick} />
    </div>
  );
}
