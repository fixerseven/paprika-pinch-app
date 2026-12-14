import fs from "node:fs";
import path from "node:path";
import type { DB } from "./db";
import { brandBySlug, brandRoot, loadBrandConfig } from "./brands";

/** A short token for one version of a file: its size and modified time. Changes whenever the file does. */
export function fileTag(stat: { size: number; mtimeMs: number }): string {
  return `${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}`;
}

/**
 * The current file tag of each media row, so pages can put it in the photo's URL
 * (`&v=`). A URL with the right tag can be cached by the phone for good: if the
 * file is replaced, its tag and so its URL change, and the phone fetches the new one.
 * Rows whose file can't be found get no tag and fall back to the short cache.
 */
export function mediaTags(db: DB, ids: number[]): Map<number, string> {
  const out = new Map<number, string>();
  const want = [...new Set(ids)].filter(Number.isInteger);
  if (!want.length) return out;
  const brands = loadBrandConfig();
  const roots = new Map<string, string | undefined>();
  const rows = db
    .prepare(
      `SELECT m.id, m.path, b.slug FROM media m JOIN versions v ON v.id = m.version_id
       JOIN posts p ON p.id = v.post_id JOIN brands b ON b.id = p.brand_id
       WHERE m.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(want)) as { id: number; path: string; slug: string }[];
  for (const r of rows) {
    if (!roots.has(r.slug)) {
      const b = brandBySlug(brands, r.slug);
      roots.set(r.slug, b && brandRoot(b));
    }
    const root = roots.get(r.slug);
    if (!root) continue;
    const abs = path.resolve(root, r.path);
    if (!abs.startsWith(root + path.sep)) continue;
    try {
      out.set(r.id, fileTag(fs.statSync(/*turbopackIgnore: true*/ abs)));
    } catch {
      // Missing file: no tag.
    }
  }
  return out;
}

/** Put the tags onto media lists in place (review cards, post pages). */
export function tagMedia<T extends { id: number; v?: string }>(db: DB, lists: T[][]): void {
  const tags = mediaTags(
    db,
    lists.flatMap((l) => l.map((m) => m.id)),
  );
  for (const l of lists) for (const m of l) m.v = tags.get(m.id);
}
