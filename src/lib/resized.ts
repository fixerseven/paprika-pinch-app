import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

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
export async function resizedCopy(file: string, width: number, etag: string): Promise<{ path: string; bytes: number }> {
  const key = crypto.createHash("sha256").update(`${file}\0${etag}\0${width}`).digest("hex").slice(0, 32);
  const out = path.join(cacheDir(), `${key}-${width}.webp`);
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
