import { isTauri } from "./env";
import { isUri } from "./paths";
import * as web from "./webfs";

export interface TreeNode { name: string; path: string; is_dir: boolean; children: TreeNode[] }

/* Every function branches once: Tauri (real paths, Rust commands) vs browser (virtual FS). */

export async function readText(p: string): Promise<string> {
  if (!isTauri) return (await web.readWebFile(p)).text();
  if (isUri(p)) { const { readTextFile } = await import("@tauri-apps/plugin-fs"); return readTextFile(p); }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string>("read_text", { path: p });
}

export async function readBytes(p: string): Promise<Uint8Array> {
  if (!isTauri) return new Uint8Array(await (await web.readWebFile(p)).arrayBuffer());
  if (isUri(p)) { const { readFile } = await import("@tauri-apps/plugin-fs"); return readFile(p); }
  const { invoke } = await import("@tauri-apps/api/core");
  return new Uint8Array(await invoke<ArrayBuffer>("read_bytes", { path: p }));
}

export async function listTree(root: string): Promise<TreeNode[]> {
  if (!isTauri) { if (!web.isWebFolder(root)) throw new Error("not a folder"); return web.webListTree(root); }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<TreeNode[]>("list_tree", { root });
}

export async function initialFiles(): Promise<string[]> {
  if (!isTauri) return [];
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string[]>("initial_files");
}

export async function watchFiles(paths: string[], onWebChange?: (p: string) => void): Promise<void> {
  if (!isTauri) { web.webWatch(paths, onWebChange ?? (() => {})); return; }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<void>("watch_files", { paths });
}

export async function pickFiles(title: string): Promise<string[]> {
  if (!isTauri) return web.webPickFiles();
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({
    title, multiple: true, directory: false,
    filters: [
      { name: "Markdown", extensions: ["md", "markdown", "mdown", "mkd", "mdx", "txt"] },
      { name: "All files", extensions: ["*"] },
    ],
  });
  return r ? (Array.isArray(r) ? r : [r]) : [];
}

export async function pickFolder(title: string): Promise<string | null> {
  if (!isTauri) return web.webPickFolder();
  const { open } = await import("@tauri-apps/plugin-dialog");
  const r = await open({ title, directory: true, multiple: false });
  return typeof r === "string" ? r : null;
}

/** Desktop: native Save dialog. Browser: regular download. Returns a label for the toast, or null if cancelled. */
export async function saveHtml(name: string, html: string): Promise<string | null> {
  if (!isTauri) {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return name;
  }
  const { save } = await import("@tauri-apps/plugin-dialog");
  const path = await save({ defaultPath: name, filters: [{ name: "HTML", extensions: ["html"] }] });
  if (!path) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke<void>("write_text", { path, content: html });
  return path;
}
