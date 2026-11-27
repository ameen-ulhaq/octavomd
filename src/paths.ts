export const MD_RE = /\.(md|markdown|mdown|mkd|mdx)$/i;
export const isUri = (p: string) => /^(content|file):\/\//i.test(p);
export const sep = (p: string) => (p.includes("\\") && !p.includes("/") ? "\\" : "/");
const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export const basename = (p: string) => {
  const d = safeDecode(p.replace(/[/\\]+$/, ""));
  return d.split(/[/\\]/).pop() || d;
};
export const dirname = (p: string) => {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return i <= 0 ? p.slice(0, i + 1) : p.slice(0, i);
};
/** Resolve a relative link against the file it appears in. */
export function resolveRel(basePath: string, rel: string): string {
  const s = sep(basePath);
  const parts = dirname(basePath).split(/[/\\]/);
  for (const seg of safeDecode(rel).split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join(s);
}
export const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
