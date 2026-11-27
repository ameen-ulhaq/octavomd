import { useState } from "react";
import type { TreeNode } from "./fs";
import type { Heading } from "./Doc";
import type { T } from "./i18n";
import { norm } from "./paths";

function Node({ n, depth, active, open, onOpen }: { n: TreeNode; depth: number; active: string | null; open: (p: string) => void; onOpen: (p: string) => void }) {
  const [exp, setExp] = useState(depth < 1);
  const pad = { paddingInlineStart: 8 + depth * 14 };
  if (n.is_dir)
    return (
      <>
        <button className="row dir" style={pad} onClick={() => setExp(!exp)} aria-expanded={exp}>
          <span className="chev">{exp ? "▾" : "▸"}</span>{n.name}
        </button>
        {exp && n.children.map((c) => <Node key={c.path} n={c} depth={depth + 1} active={active} open={open} onOpen={onOpen} />)}
      </>
    );
  return (
    <button className={"row file" + (active && norm(active) === norm(n.path) ? " active" : "")} style={pad} title={n.path} onClick={() => onOpen(n.path)}>
      <span className="ico">¶</span>{n.name.replace(/\.(md|markdown|mdown|mkd|mdx)$/i, "")}
    </button>
  );
}

interface Props {
  t: T; view: "files" | "outline"; setView: (v: "files" | "outline") => void;
  tree: TreeNode[] | null; root: string | null; active: string | null; onOpen: (p: string) => void;
  headings: Heading[]; onJump: (id: string) => void; onPickFolder: () => void;
}
export default function Sidebar(p: Props) {
  const { t } = p;
  return (
    <aside className="sidebar">
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={p.view === "files"} className={p.view === "files" ? "on" : ""} onClick={() => p.setView("files")}>{t("files")}</button>
        <button role="tab" aria-selected={p.view === "outline"} className={p.view === "outline" ? "on" : ""} onClick={() => p.setView("outline")}>{t("outline")}</button>
      </div>
      <div className="side-body">
        {p.view === "files" ? (
          p.tree === null ? (
            <button className="side-cta" onClick={p.onPickFolder}>{t("open_folder")}</button>
          ) : p.tree.length === 0 ? (
            <div className="muted pad">{t("empty_folder")}</div>
          ) : (
            p.tree.map((n) => <Node key={n.path} n={n} depth={0} active={p.active} open={p.onOpen} onOpen={p.onOpen} />)
          )
        ) : p.headings.length === 0 ? (
          <div className="muted pad">{t("no_headings")}</div>
        ) : (
          (() => { const min = Math.min(...p.headings.map((h) => h.level)); return p.headings.map((h, i) => (
            <button key={h.id + i} className="row toc" style={{ paddingInlineStart: 10 + (h.level - min) * 14 }} onClick={() => p.onJump(h.id)}>{h.text}</button>
          )); })()
        )}
      </div>
    </aside>
  );
}
