/**
 * Browser-side virtual file system. The web build has no real paths, so every opened file or
 * folder gets a virtual path "web://<n>/<relative path>" backed by a File or a FileSystemHandle.
 * Chromium gets live reload through handles; other browsers fall back to <input type=file>.
 */
import type { TreeNode } from "./fs";
import { MD_RE } from "./paths";

interface Entry { file?: File; handle?: FileSystemFileHandle; mtime?: number }
const store = new Map<string, Entry>();
let seq = 0;
const MAX_ENTRIES = 20000;
const SKIP = (name: string) => name.startsWith(".") || name === "node_modules";

type AnyHandle = FileSystemHandle & { kind: "file" | "directory" };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = window as any;

export const webSupportsHandles = () => typeof w.showOpenFilePicker === "function";

function addFile(path: string, file?: File, handle?: FileSystemFileHandle) {
  if (store.size < MAX_ENTRIES) store.set(path, { file, handle });
}
const newRoot = () => `web://${++seq}`;

export async function readWebFile(path: string): Promise<File> {
  const e = store.get(path);
  if (!e) throw new Error("File no longer available: " + path);
  return e.handle ? e.handle.getFile() : e.file!;
}

async function walkHandle(dir: FileSystemDirectoryHandle, prefix: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for await (const [name, h] of (dir as any).entries() as AsyncIterable<[string, AnyHandle]>) {
    if (SKIP(name)) continue;
    if (h.kind === "directory") await walkHandle(h as FileSystemDirectoryHandle, prefix + name + "/");
    else addFile(prefix + name, undefined, h as FileSystemFileHandle);
  }
}
async function walkEntry(entry: FileSystemEntry, prefix: string) {
  if (SKIP(entry.name)) return;
  if (entry.isFile) {
    const file = await new Promise<File>((r, j) => (entry as FileSystemFileEntry).file(r, j));
    addFile(prefix + entry.name, file);
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    let batch: FileSystemEntry[];
    do {
      batch = await new Promise<FileSystemEntry[]>((r, j) => reader.readEntries(r, j));
      for (const c of batch) await walkEntry(c, prefix + entry.name + "/");
    } while (batch.length);
  }
}

function inputPick(opts: { dir?: boolean; accept?: string; multiple?: boolean }): Promise<File[]> {
  return new Promise((resolve) => {
    const i = document.createElement("input");
    i.type = "file";
    if (opts.dir) (i as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
    if (opts.accept) i.accept = opts.accept;
    i.multiple = !!opts.multiple;
    i.style.display = "none";
    i.onchange = () => { resolve([...(i.files ?? [])]); i.remove(); };
    i.oncancel = () => { resolve([]); i.remove(); };
    document.body.append(i);
    i.click();
  });
}

export async function webPickFiles(): Promise<string[]> {
  if (webSupportsHandles()) {
    try {
      const hs: FileSystemFileHandle[] = await w.showOpenFilePicker({ multiple: true, types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown", ".mdown", ".mkd", ".mdx"], "text/plain": [".txt"] } }] });
      const root = newRoot();
      return hs.map((h) => { const p = `${root}/${h.name}`; addFile(p, undefined, h); return p; });
    } catch (e) { if ((e as Error).name === "AbortError") return []; }
  }
  const files = await inputPick({ accept: ".md,.markdown,.mdown,.mkd,.mdx,.txt,text/markdown,text/plain", multiple: true });
  const root = newRoot();
  return files.map((f) => { const p = `${root}/${f.name}`; addFile(p, f); return p; });
}

export async function webPickFolder(): Promise<string | null> {
  const root = newRoot();
  if (typeof w.showDirectoryPicker === "function") {
    try { const dh: FileSystemDirectoryHandle = await w.showDirectoryPicker(); const r = `${root}/${dh.name}`; await walkHandle(dh, r + "/"); return r; }
    catch (e) { if ((e as Error).name === "AbortError") return null; }
  }
  const files = await inputPick({ dir: true });
  if (!files.length) return null;
  let top = "";
  for (const f of files) {
    const rel = (f as File & { webkitRelativePath: string }).webkitRelativePath || f.name;
    top = rel.split("/")[0];
    if (rel.split("/").some(SKIP)) continue;
    addFile(`${root}/${rel}`, f);
  }
  return `${root}/${top}`;
}

/** Files or folders dropped onto the page. Returns virtual paths for App to open. */
export async function webIngestDrop(dt: DataTransfer): Promise<string[]> {
  const out: string[] = [];
  const root = newRoot();
  const items = [...dt.items].filter((i) => i.kind === "file");
  // webkitGetAsEntry / getAsFileSystemHandle must be called synchronously, before any await
  const jobs = items.map((it) => ({ handle: (it as unknown as { getAsFileSystemHandle?: () => Promise<AnyHandle | null> }).getAsFileSystemHandle?.(), entry: it.webkitGetAsEntry?.() ?? null, file: it.getAsFile() }));
  for (const j of jobs) {
    const h = j.handle ? await j.handle.catch(() => null) : null;
    if (h?.kind === "directory") { const r = `${root}/${h.name}`; await walkHandle(h as FileSystemDirectoryHandle, r + "/"); out.push(r); }
    else if (h?.kind === "file") { const p = `${root}/${h.name}`; addFile(p, undefined, h as FileSystemFileHandle); out.push(p); }
    else if (j.entry?.isDirectory) { const r = `${root}/${j.entry.name}`; await walkEntry(j.entry, root + "/"); out.push(r); }
    else if (j.file) { const p = `${root}/${j.file.name}`; addFile(p, j.file); out.push(p); }
  }
  return out;
}

export function webListTree(rootPath: string): TreeNode[] {
  const prefix = rootPath + "/";
  const top: TreeNode[] = [];
  const dirs = new Map<string, TreeNode>();
  const paths = [...store.keys()].filter((p) => p.startsWith(prefix) && MD_RE.test(p)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const p of paths) {
    const parts = p.slice(prefix.length).split("/");
    let list = top, cur = rootPath;
    for (let i = 0; i < parts.length - 1; i++) {
      cur += "/" + parts[i];
      let d = dirs.get(cur);
      if (!d) { d = { name: parts[i], path: cur, is_dir: true, children: [] }; dirs.set(cur, d); list.push(d); }
      list = d.children;
    }
    list.push({ name: parts[parts.length - 1], path: p, is_dir: false, children: [] });
  }
  const sortRec = (l: TreeNode[]) => { l.sort((a, b) => Number(b.is_dir) - Number(a.is_dir)); l.forEach((n) => sortRec(n.children)); };
  sortRec(top);
  return top;
}
export const isWebFolder = (p: string) => p.startsWith("web://") && ![...store.keys()].includes(p) && [...store.keys()].some((k) => k.startsWith(p + "/"));

// ---- live reload (Chromium handles) ----
let timer = 0;
export function webWatch(paths: string[], onChange: (p: string) => void) {
  clearInterval(timer);
  const hs = paths.filter((p) => store.get(p)?.handle);
  if (!hs.length) return;
  timer = window.setInterval(async () => {
    for (const p of hs) {
      const e = store.get(p); if (!e?.handle) continue;
      try { const m = (await e.handle.getFile()).lastModified; if (e.mtime && m !== e.mtime) onChange(p); e.mtime = m; } catch { /* permission or file gone */ }
    }
  }, 1500);
}

// ---- installed PWA: "Open with" ----
export function webLaunchQueue(cb: (paths: string[]) => void) {
  if (!("launchQueue" in w)) return;
  w.launchQueue.setConsumer(async (p: { files?: FileSystemFileHandle[] }) => {
    if (!p.files?.length) return;
    const root = newRoot(); const out: string[] = [];
    for (const h of p.files) { const path = `${root}/${h.name}`; addFile(path, undefined, h); out.push(path); }
    cb(out);
  });
}

export async function webOpenLocal(path: string) {
  const f = await readWebFile(path);
  window.open(URL.createObjectURL(f), "_blank", "noopener");
}
