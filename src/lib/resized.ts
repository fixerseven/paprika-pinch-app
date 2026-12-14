import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { DB } from "./db";
import { brandBySlug, brandRoot, fileInBrand, type BrandConfig } from "./brands";
import { fileTag } from "./mediaStamp";

/** The only widths the app asks for: list thumbnails and the full-screen card. */
export const RESIZE_WIDTHS = [240, 1080];

/** Where resized copies are kept: next to the database, in data/resized. */
function cacheDir(): string {
  const db = process.env.PINCH_DB_PATH || "./data/pinch.db";
  return path.join(path.dirname(path.resolve(db)), "resized");
}

const pending = new Map<string, Promise<{ path: string; bytes: number }>>();

/**
 * A WebP copy of an image, at most `width` wide, made once per version of the file
 * (the etag changes when the file does) and served from disk after that.
 */
function copyPath(file: string, width: number, etag: string): string {
  const key = crypto.createHash("sha256").update(`${file}\0${etag}\0${width}`).digest("hex").slice(0, 32);
  return path.join(cacheDir(), `${key}-${width}.webp`);
}

export async function resizedCopy(file: string, width: number, etag: string): Promise<{ path: string; bytes: number }> {
  const out = copyPath(file, width, etag);
  try {
    return { path: out, bytes: fs.statSync(out).size };
  } catch {
    // Not made yet.
  }
  let job = pending.get(out);
  if (!job) {
    job = (async () => {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const tmp = `${out}.${process.pid}.tmp`;
      await sharp(file).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toFile(tmp);
      fs.renameSync(tmp, out);
      return { path: out, bytes: fs.statSync(out).size };
    })().finally(() => pending.delete(out));
    pending.set(out, job);
  }
  return job;
}

/**
 * Make the small copies ahead of time for every photo still to be reviewed or posted,
 * so the first person to open a post doesn't wait for the resize (about 0.3 s a photo,
 * much more when the Mac is busy). Runs after each import; only missing copies cost
 * anything. One photo at a time, to stay out of the way of the web server.
 */
export async function warmResized(
  db: DB,
  brands: BrandConfig[],
  opts: { now?: Date; limit?: number } = {},
): Promise<{ made: number; failed: number }> {
  const since = new Date((opts.now ?? new Date()).getTime() - 86_400_000).toISOString();
  const rows = db
    .prepare(
      `SELECT m.path, b.slug FROM media m JOIN posts p ON p.current_version_id = m.version_id
       JOIN brands b ON b.id = p.brand_id
       WHERE m.kind = 'image' AND p.state NOT IN ('published', 'rejected') AND p.scheduled_at >= ?
       ORDER BY p.scheduled_at`,
    )
    .all(since) as { path: string; slug: string }[];
  let made = 0;
  let failed = 0;
  const limit = opts.limit ?? 400;
  for (const r of rows) {
    if (made >= limit) break;
    const brand = brandBySlug(brands, r.slug);
    const root = brand && brandRoot(brand);
    if (!root || !/\.(png|jpe?g|webp)$/i.test(r.path)) continue;
    const file = fileInBrand(root, r.path);
    if (!file) continue;
    let etag: string;
    try {
      etag = `W/"${fileTag(fs.statSync(/*turbopackIgnore: true*/ file))}"`;
    } catch {
      continue;
    }
    for (const w of RESIZE_WIDTHS) {
      if (fs.existsSync(copyPath(file, w, etag))) continue;
      try {
        await resizedCopy(file, w, etag);
        made++;
      } catch {
        failed++;
      }
    }
  }
  return { made, failed };
}
