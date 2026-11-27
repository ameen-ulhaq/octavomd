import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Doc, { type Heading, type Tab } from "./Doc";
import Sidebar from "./Sidebar";
import Palette, { type Item } from "./Palette";
import SettingsDialog from "./SettingsDialog";
import Icon from "./Icon";
import { initialFiles, listTree, pickFiles, pickFolder, saveHtml, readText, watchFiles, type TreeNode } from "./fs";
import { emitWebFileChanged, onDragDrop, onFileChanged, onOpenFiles, setWindowTitle } from "./platform";
import { isTauri, RELEASES_URL } from "./env";
import { basename, isUri, MD_RE, norm } from "./paths";
import { loadRaw, save, useResolvedTheme, useSettings } from "./settings";
import { detectLang, LANGS, makeT } from "./i18n";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";
interface Session { paths: string[]; active: string | null; root: string | null }

export default function App() {
  const [s, setS] = useSettings();
  const lang = detectLang(s.lang);
  const t = useMemo(() => makeT(lang), [lang]);
  const theme = useResolvedTheme(s.theme);

  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [root, setRoot] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode[] | null>(null);
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [view, setView] = useState<"files" | "outline">("files");
  const [recents, setRecents] = useState<string[]>(() => loadRaw("octavomd.recents", []));
  const [palette, setPalette] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [find, setFind] = useState("");
  const [findCount, setFindCount] = useState({ n: 0, i: 0 });
  const [findStep, setFindStep] = useState({ n: 0, dir: 1 });
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const nextId = useRef(1);
  const scrolls = useRef(new Map<number, number>());
  const tabsRef = useRef(tabs); tabsRef.current = tabs;
  const findInput = useRef<HTMLInputElement>(null);
  const ready = useRef(false);

  const active = tabs.find((x) => x.id === activeId) ?? null;
  const say = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(""), 2200); }, []);

  // ---------- theme / language on <html> ----------
  useEffect(() => {
    const r = document.documentElement;
    r.dataset.theme = theme; r.lang = lang; r.dir = LANGS[lang]?.rtl ? "rtl" : "ltr";
    r.style.setProperty("--fs", s.fontSize + "px");
    r.dataset.width = s.width; r.dataset.font = s.font;
  }, [theme, lang, s.fontSize, s.width, s.font]);

  // the outline belongs to the active document: clear it when the tab closes or changes
  useEffect(() => { setHeadings([]); }, [activeId]);

  useEffect(() => { setWindowTitle(active ? `${active.name} — OctavoMD` : "OctavoMD"); }, [active?.name]);

  // ---------- opening ----------
  const rememberRecent = useCallback((p: string) => {
    if (!isTauri) return; // browser paths are virtual and don't survive a reload
    setRecents((r) => { const n = [p, ...r.filter((x) => norm(x) !== norm(p))].slice(0, 12); save("octavomd.recents", n); return n; });
  }, []);

  const openPath = useCallback(async (path: string, hash?: string) => {
    const ex = tabsRef.current.find((x) => x.path && norm(x.path) === norm(path));
    if (ex) { setActiveId(ex.id); if (hash) setTimeout(() => document.getElementById(decodeURIComponent(hash))?.scrollIntoView(), 60); return; }
    try {
      const text = await readText(path);
      const tab: Tab = { id: nextId.current++, path, name: basename(path), text };
      setTabs((ts) => [...ts, tab]); setActiveId(tab.id); rememberRecent(path);
      if (hash) setTimeout(() => document.getElementById(decodeURIComponent(hash))?.scrollIntoView(), 120);
    } catch (e) { say(`${t("open_error")}: ${basename(path)}`); console.error(e); }
  }, [rememberRecent, say, t]);

  const openFolder = useCallback(async (path: string) => {
    try {
      const tr = await listTree(path); setRoot(path); setTree(tr); setView("files"); setS({ sidebar: true });
      if (!tabsRef.current.length) { const rd = tr.find((n) => !n.is_dir && /^readme\.(md|markdown)$/i.test(n.name)); if (rd) await openPath(rd.path); }
      return tr;
    }
    catch { say(`${t("open_error")}: ${basename(path)}`); return null; }
  }, [say, t, setS]);

  const openMany = useCallback(async (paths: string[]) => {
    for (const p of paths) {
      if (!isUri(p) && !MD_RE.test(p) && !/\.(txt)$/i.test(p)) {
        let isDir = false; try { await listTree(p); isDir = true; } catch { /* not a folder */ }
        if (isDir) { await openFolder(p); continue; }
      }
      await openPath(p);
    }
  }, [openFolder, openPath]);

  const closeTab = useCallback((id: number) => {
    setTabs((ts) => {
      const i = ts.findIndex((x) => x.id === id); const n = ts.filter((x) => x.id !== id);
      if (id === activeId) setActiveId(n.length ? n[Math.min(i, n.length - 1)].id : null);
      return n;
    });
    scrolls.current.delete(id);
  }, [activeId]);

  const doOpenFile = async () => { const ps = await pickFiles(t("open_file")); await openMany(ps); };
  const doOpenFolder = async () => { const p = await pickFolder(t("open_folder")); if (p) await openFolder(p); };

  // ---------- startup: launch args + restore session ----------
  useEffect(() => {
    (async () => {
      const args = await initialFiles().catch(() => [] as string[]);
      if (args.length) await openMany(args);
      else if (isTauri) {
        const sess = loadRaw<Session>("octavomd.session", { paths: [], active: null, root: null });
        if (sess.root) await openFolder(sess.root);
        for (const p of sess.paths) await openPath(p);
        if (sess.active) { const a = tabsRef.current.find((x) => x.path === sess.active); if (a) setActiveId(a.id); }
      }
      ready.current = true;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready.current || !isTauri) return;
    save("octavomd.session", { paths: tabs.map((x) => x.path).filter(Boolean), active: active?.path ?? null, root } as Session);
  }, [tabs, activeId, root]);

  // ---------- OS events: second instance, Finder open, file watching, drag&drop ----------
  useEffect(() => {
    const subs = [
      onOpenFiles((paths) => openMany(paths)),
      onFileChanged(async (path) => {
        const tb = tabsRef.current.find((x) => x.path && norm(x.path) === norm(path)); if (!tb) return;
        try { const text = await readText(tb.path!); if (text !== tb.text) setTabs((ts) => ts.map((x) => (x.id === tb.id ? { ...x, text } : x))); } catch { /* file mid-save */ }
      }),
      onDragDrop({ active: setDrag, drop: (paths) => openMany(paths) }),
    ];
    return () => { subs.forEach((p) => p.then((f) => f())); };
  }, [openMany]);

  useEffect(() => { watchFiles(tabs.map((x) => x.path).filter((p): p is string => !!p && !isUri(p)), emitWebFileChanged).catch(() => {}); }, [tabs.map((x) => x.path).join("|")]);

  // ---------- export ----------
  const exportHtml = async () => {
    const art = document.querySelector(".markdown-body"); if (!art || !active) return;
    const css = [...document.styleSheets].map((sh) => { try { return [...sh.cssRules].map((r) => r.cssText).join("\n"); } catch { return ""; } }).join("\n");
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
    const html = `<!doctype html><html lang="${lang}" data-theme="${theme}" data-width="${s.width}" data-font="${s.font}" style="--fs:${s.fontSize}px"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(active.name)}</title><style>${css}</style></head><body class="export"><div class="doc-scroll"><article class="markdown-body">${art.innerHTML}</article></div></body></html>`;
    try { const where = await saveHtml(active.name.replace(/\.[^.]+$/, "") + ".html", html); if (where) say(`✓ ${basename(where)}`); } catch { say(t("open_error")); }
  };
  const printPdf = () => window.print();

  // ---------- shortcuts ----------
  const cycleTheme = () => { const order = ["system", "light", "dark", "sepia"] as const; setS({ theme: order[(order.indexOf(s.theme) + 1) % order.length] }); };
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  const openFind = () => { setFindOpen(true); setTimeout(() => { findInput.current?.focus(); findInput.current?.select(); }, 0); };
  const switchTab = (d: number) => { if (tabs.length < 2) return; const i = tabs.findIndex((x) => x.id === activeId); setActiveId(tabs[(i + d + tabs.length) % tabs.length].id); };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const m = e.ctrlKey || e.metaKey; if (!m && e.key !== "Escape") return;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") { if (findOpen) { setFindOpen(false); setFind(""); } return; }
      if (k === "o") { e.preventDefault(); e.shiftKey ? doOpenFolder() : doOpenFile(); }
      else if (k === "k" || k === "p") { e.preventDefault(); setPalette(true); }
      else if (k === "f") { e.preventDefault(); openFind(); }
      else if (k === "w") { e.preventDefault(); if (activeId) closeTab(activeId); }
      else if (k === "b") { e.preventDefault(); setS({ sidebar: !s.sidebar }); }
      else if (k === ",") { e.preventDefault(); setSettingsOpen(true); }
      else if (k === "tab") { e.preventDefault(); switchTab(e.shiftKey ? -1 : 1); }
      else if (k === "=" || k === "+") { e.preventDefault(); setS({ fontSize: Math.min(28, s.fontSize + 1) }); }
      else if (k === "-") { e.preventDefault(); setS({ fontSize: Math.max(12, s.fontSize - 1) }); }
      else if (k === "0") { e.preventDefault(); setS({ fontSize: 17 }); }
    };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  });

  // ---------- palette items ----------
  const items: Item[] = useMemo(() => {
    const cmds: Item[] = [
      { id: "c-of", group: t("commands"), label: t("open_file"), hint: MOD + "O", run: doOpenFile },
      { id: "c-od", group: t("commands"), label: t("open_folder"), hint: MOD + "⇧O", run: doOpenFolder },
      { id: "c-sb", group: t("commands"), label: t("toggle_sidebar"), hint: MOD + "B", run: () => setS({ sidebar: !s.sidebar }) },
      { id: "c-th", group: t("commands"), label: t("next_theme"), run: cycleTheme },
      { id: "c-fd", group: t("commands"), label: t("find"), hint: MOD + "F", run: openFind },
      { id: "c-st", group: t("commands"), label: t("settings"), hint: MOD + ",", run: () => setSettingsOpen(true) },
      { id: "c-eh", group: t("commands"), label: t("export_html"), run: exportHtml },
      { id: "c-pr", group: t("commands"), label: t("print_pdf"), run: printPdf },
      { id: "c-ct", group: t("commands"), label: t("close_tab"), hint: MOD + "W", run: () => activeId && closeTab(activeId) },
    ];
    const flat: Item[] = [];
    const walk = (ns: TreeNode[], pre: string) => ns.forEach((n) => (n.is_dir ? walk(n.children, pre + n.name + "/") : flat.push({ id: n.path, group: t("opened_files"), label: pre + n.name, run: () => openPath(n.path) })));
    if (tree) walk(tree, "");
    const rec: Item[] = recents.filter((r) => !flat.some((f) => f.id === r)).map((r) => ({ id: "r" + r, group: t("recent"), label: basename(r), run: () => openPath(r) }));
    const hs: Item[] = headings.map((h, i) => ({ id: "h" + i, group: t("outline"), label: h.text, run: () => jump(h.id) }));
    return [...cmds, ...flat, ...rec, ...hs];
  }, [t, tree, recents, headings, s.sidebar, s.theme, activeId, active?.name]);

  // ---------- render ----------
  const showSide = s.sidebar;
  return (
    <div className={"app" + (drag ? " dragging" : "")}>
      <header className="toolbar">
        <button className="icon" onClick={() => setS({ sidebar: !s.sidebar })} title={`${t("toggle_sidebar")} (${MOD}B)`} aria-label={t("toggle_sidebar")}><Icon n="sidebar" /></button>
        <button className="icon" onClick={doOpenFile} title={`${t("open_file")} (${MOD}O)`} aria-label={t("open_file")}><Icon n="file" /></button>
        <button className="icon" onClick={doOpenFolder} title={`${t("open_folder")} (${MOD}⇧O)`} aria-label={t("open_folder")}><Icon n="folder" /></button>
        <div className="spacer" />
        <button className="pal-btn" onClick={() => setPalette(true)}><Icon n="command" size={15} /><span>{t("palette").replace("…", "")}</span><kbd>{MOD}K</kbd></button>
        <div className="spacer" />
        <button className="icon" onClick={openFind} title={`${t("find")} (${MOD}F)`} aria-label={t("find")}><Icon n="search" /></button>
        <button className="icon" onClick={exportHtml} disabled={!active} title={t("export_html")} aria-label={t("export_html")}><Icon n="code" /></button>
        <button className="icon" onClick={printPdf} disabled={!active} title={t("print_pdf")} aria-label={t("print_pdf")}><Icon n="print" /></button>
        <button className="icon" onClick={cycleTheme} title={t("next_theme")} aria-label={t("next_theme")}><Icon n={theme === "dark" ? "moon" : "sun"} /></button>
        <button className="icon" onClick={() => setSettingsOpen(true)} title={`${t("settings")} (${MOD},)`} aria-label={t("settings")}><Icon n="sliders" /></button>
      </header>

      <div className="body">
        {showSide && (
          <Sidebar t={t} view={view} setView={setView} tree={tree} root={root} active={active?.path ?? null} onOpen={openPath}
            headings={headings} onJump={jump} onPickFolder={doOpenFolder} />
        )}
        {showSide && <div className="side-scrim" onClick={() => setS({ sidebar: false })} />}
        <main className="content">
          {tabs.length > 0 && (
            <div className="tabs" role="tablist">
              {tabs.map((x) => (
                <div key={x.id} role="tab" aria-selected={x.id === activeId} className={"tab" + (x.id === activeId ? " on" : "")} onClick={() => setActiveId(x.id)} onAuxClick={(e) => e.button === 1 && closeTab(x.id)} title={x.path ?? x.name}>
                  <span className="tname">{x.name}</span>
                  <button className="tx" onClick={(e) => { e.stopPropagation(); closeTab(x.id); }} aria-label={t("close_tab")}><Icon n="x" size={13} /></button>
                </div>
              ))}
            </div>
          )}
          {findOpen && (
            <div className="findbar">
              <Icon n="search" size={15} />
              <input ref={findInput} value={find} placeholder={t("find")} onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") setFindStep((f) => ({ n: f.n + 1, dir: e.shiftKey ? -1 : 1 })); if (e.key === "Escape") { setFindOpen(false); setFind(""); } }} />
              <span className="muted">{find ? (findCount.n ? `${findCount.i}/${findCount.n}` : t("no_results")) : ""}</span>
              <button className="icon sm" onClick={() => setFindStep((f) => ({ n: f.n + 1, dir: -1 }))} aria-label="Previous"><Icon n="up" size={15} /></button>
              <button className="icon sm" onClick={() => setFindStep((f) => ({ n: f.n + 1, dir: 1 }))} aria-label="Next"><Icon n="down" size={15} /></button>
              <button className="icon sm" onClick={() => { setFindOpen(false); setFind(""); }} aria-label={t("close")}><Icon n="x" size={15} /></button>
            </div>
          )}
          {active ? (
            <Doc key={active.id} tab={active} theme={theme} t={t} find={find} findStep={findStep}
              scrollInit={scrolls.current.get(active.id) ?? 0} onScroll={(y) => scrolls.current.set(active.id, y)}
              onHeadings={setHeadings} onNavigate={openPath} onFindCount={(n, i) => setFindCount({ n, i })} />
          ) : (
            <div className="welcome">
              <img src="./favicon.svg" alt="" width={84} height={84} />
              <h1>{t("welcome_title")}</h1>
              <p>{t("welcome_sub")}</p>
              <div className="cta">
                <button className="primary" onClick={doOpenFile}><Icon n="file" size={16} /> {t("open_file")}</button>
                <button onClick={doOpenFolder}><Icon n="folder" size={16} /> {t("open_folder")}</button>
              </div>
              <p className="muted small">{t("drop_hint")}</p>
              {!isTauri && <p className="muted small"><a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">Download the desktop app</a> · files stay on your device</p>}
              {recents.length > 0 && (
                <div className="recents">
                  <h3>{t("recent")}</h3>
                  {recents.slice(0, 6).map((r) => (
                    <button key={r} className="recent" onClick={() => openPath(r)} title={r}><span>{basename(r)}</span><span className="muted path">{r}</span></button>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
      {drag && <div className="dropzone">{t("drop_hint")}</div>}
      {toast && <div className="toast" role="status">{toast}</div>}
      {palette && <Palette items={items} placeholder={t("palette")} empty={t("no_results")} onClose={() => setPalette(false)} />}
      {settingsOpen && <SettingsDialog s={s} set={setS} t={t} onClose={() => setSettingsOpen(false)} />}
      {busy && null}
    </div>
  );
}
