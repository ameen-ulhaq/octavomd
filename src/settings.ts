import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark" | "sepia";
export interface Settings {
  theme: ThemePref; fontSize: number; width: "narrow" | "medium" | "wide" | "full";
  font: "sans" | "serif" | "mono"; lang: string; sidebar: boolean;
}
export const DEFAULTS: Settings = { theme: "system", fontSize: 17, width: "medium", font: "sans", lang: "", sidebar: true };

export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? { ...(typeof fallback === "object" && !Array.isArray(fallback) ? fallback : {}), ...JSON.parse(v) } : fallback; }
  catch { return fallback; }
}
export function loadRaw<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
export function save(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }

export function useSettings() {
  const [s, setS] = useState<Settings>(() => load("octavomd.settings", DEFAULTS));
  useEffect(() => save("octavomd.settings", s), [s]);
  return [s, (patch: Partial<Settings>) => setS((o) => ({ ...o, ...patch }))] as const;
}

export function useResolvedTheme(pref: ThemePref): "light" | "dark" | "sepia" {
  const mq = typeof matchMedia !== "undefined" ? matchMedia("(prefers-color-scheme: dark)") : null;
  const [dark, setDark] = useState(!!mq?.matches);
  useEffect(() => {
    if (!mq) return;
    const f = () => setDark(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return pref === "system" ? (dark ? "dark" : "light") : pref;
}
