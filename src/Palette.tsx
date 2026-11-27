import { useEffect, useMemo, useRef, useState } from "react";

export interface Item { id: string; label: string; hint?: string; group: string; run: () => void }

function score(q: string, s: string): number {
  if (!q) return 1;
  q = q.toLowerCase(); s = s.toLowerCase();
  const idx = s.indexOf(q); if (idx >= 0) return 1000 - idx;
  let i = 0, sc = 0, last = -2;
  for (let j = 0; j < s.length && i < q.length; j++) if (s[j] === q[i]) { sc += last === j - 1 ? 3 : 1; last = j; i++; }
  return i === q.length ? sc : 0;
}

export default function Palette({ items, placeholder, empty, onClose }: { items: Item[]; placeholder: string; empty: string; onClose: () => void }) {
  const [q, setQ] = useState(""); const [sel, setSel] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => items.map((it) => ({ it, s: score(q, it.label) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 60).map((x) => x.it), [q, items]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector(".sel")?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const run = (it?: Item) => { if (!it) return; onClose(); it.run(); };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <input autoFocus value={q} placeholder={placeholder} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, shown.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            else if (e.key === "Enter") run(shown[sel]);
          }} />
        <div className="plist" ref={list}>
          {shown.length === 0 && <div className="muted pad">{empty}</div>}
          {shown.map((it, i) => (
            <button key={it.id} className={"prow" + (i === sel ? " sel" : "")} onMouseMove={() => setSel(i)} onClick={() => run(it)}>
              <span className="grp">{it.group}</span><span className="lbl">{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
