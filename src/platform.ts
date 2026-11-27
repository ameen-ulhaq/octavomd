/** Window / OS integration with a browser fallback for each feature. */
import { isTauri } from "./env";
import * as web from "./webfs";

type Off = () => void;

export async function onOpenFiles(cb: (paths: string[]) => void): Promise<Off> {
  if (!isTauri) { web.webLaunchQueue(cb); return () => {}; }
  const { listen } = await import("@tauri-apps/api/event");
  return listen<string[]>("open-files", (e) => cb(e.payload));
}

export async function onFileChanged(cb: (path: string) => void): Promise<Off> {
  if (!isTauri) { const h = (e: Event) => cb((e as CustomEvent<string>).detail); addEventListener("octavomd:file-changed", h); return () => removeEventListener("octavomd:file-changed", h); }
  const { listen } = await import("@tauri-apps/api/event");
  return listen<string>("file-changed", (e) => cb(e.payload));
}
export const emitWebFileChanged = (p: string) => dispatchEvent(new CustomEvent("octavomd:file-changed", { detail: p }));

export async function onDragDrop(h: { active: (on: boolean) => void; drop: (paths: string[]) => void }): Promise<Off> {
  if (isTauri) {
    const { getCurrentWebview } = await import("@tauri-apps/api/webview");
    return getCurrentWebview().onDragDropEvent((e) => {
      const t = e.payload.type;
      if (t === "enter" || t === "over") h.active(true);
      else if (t === "leave") h.active(false);
      else if (t === "drop") { h.active(false); h.drop(e.payload.paths); }
    });
  }
  const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); h.active(true); } };
  const leave = (e: DragEvent) => { if (!e.relatedTarget) h.active(false); };
  const drop = async (e: DragEvent) => { if (!e.dataTransfer?.types.includes("Files")) return; e.preventDefault(); h.active(false); h.drop(await web.webIngestDrop(e.dataTransfer)); };
  addEventListener("dragover", over); addEventListener("dragleave", leave); addEventListener("drop", drop);
  return () => { removeEventListener("dragover", over); removeEventListener("dragleave", leave); removeEventListener("drop", drop); };
}

export async function setWindowTitle(t: string) {
  document.title = t;
  if (!isTauri) return;
  try { const { getCurrentWindow } = await import("@tauri-apps/api/window"); await getCurrentWindow().setTitle(t); } catch { /* ignore */ }
}

export async function openExternalUrl(url: string) {
  if (!isTauri) { window.open(url, "_blank", "noopener,noreferrer"); return; }
  const { openUrl } = await import("@tauri-apps/plugin-opener"); await openUrl(url);
}
export async function openLocalFile(path: string) {
  if (!isTauri) { await web.webOpenLocal(path); return; }
  const { openPath } = await import("@tauri-apps/plugin-opener"); await openPath(path);
}
