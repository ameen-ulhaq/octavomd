/** True when running inside the Tauri shell (desktop / mobile app), false in a plain browser. */
export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
export const REPO = "ameen-ulhaq/octavomd";
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
