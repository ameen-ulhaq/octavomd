import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import rehypeStringify from "rehype-stringify";
import DOMPurify from "dompurify";

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSlug)
  .use(rehypeKatex, { output: "html", throwOnError: false } as never)
  .use(rehypeHighlight, { detect: false, ignoreMissing: true })
  .use(rehypeStringify);

export interface Rendered { html: string; meta: Record<string, string> | null }

/** Split off a leading YAML front-matter block (simple key: value pairs only). */
export function splitFrontMatter(src: string): { body: string; meta: Record<string, string> | null } {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(src);
  if (!m) return { body: src, meta: null };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_.-]+):\s*(.*)$/.exec(line);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  return { body: src.slice(m[0].length), meta: Object.keys(meta).length ? meta : null };
}

export async function renderMarkdown(src: string): Promise<Rendered> {
  const { body, meta } = splitFrontMatter(src);
  const file = await processor.process(body);
  const html = DOMPurify.sanitize(String(file), {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    ADD_ATTR: ["target"],
  });
  return { html, meta };
}
