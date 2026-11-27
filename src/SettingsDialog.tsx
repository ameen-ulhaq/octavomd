import type { Settings } from "./settings";
import { LANGS, type T } from "./i18n";

export default function SettingsDialog({ s, set, t, onClose }: { s: Settings; set: (p: Partial<Settings>) => void; t: T; onClose: () => void }) {
  const Seg = <K extends keyof Settings>({ k, opts }: { k: K; opts: [Settings[K], string][] }) => (
    <div className="seg wide">{opts.map(([v, label]) => <button key={String(v)} className={s[k] === v ? "on" : ""} onClick={() => set({ [k]: v } as Partial<Settings>)}>{label}</button>)}</div>
  );
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t("settings")}>
        <header><h2>{t("settings")}</h2><button className="icon" onClick={onClose} aria-label={t("close")}>✕</button></header>
        <label>{t("theme")}</label>
        <Seg k="theme" opts={[["system", t("system")], ["light", t("light")], ["dark", t("dark")], ["sepia", t("sepia")]]} />
        <label>{t("font_size")} · {s.fontSize}px</label>
        <input type="range" min={12} max={28} value={s.fontSize} onChange={(e) => set({ fontSize: +e.target.value })} />
        <label>{t("width")}</label>
        <Seg k="width" opts={[["narrow", t("narrow")], ["medium", t("medium")], ["wide", t("wide")], ["full", t("full")]]} />
        <label>{t("font")}</label>
        <Seg k="font" opts={[["sans", t("sans")], ["serif", t("serif")], ["mono", t("mono")]]} />
        <label>{t("language")}</label>
        <select value={s.lang} onChange={(e) => set({ lang: e.target.value })}>
          <option value="">{t("auto")}</option>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
        </select>
      </div>
    </div>
  );
}
