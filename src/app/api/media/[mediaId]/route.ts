import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { getDb } from "@/lib/db";
import { brandBySlug, brandRoot, fileInBrand, loadBrandConfig } from "@/lib/brands";
import { cookies } from "next/headers";
import { COOKIE, readSession } from "@/lib/auth";
import { resizedCopy, RESIZE_WIDTHS } from "@/lib/resized";
import { fileTag } from "@/lib/mediaStamp";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
};

/**
 * Serve one media file, read-only, from inside its own brand's folder.
 * The path comes from the database, never from the URL, and must stay inside
 * the brand's root, so an Andar post can never show a Nest file or vice versa.
 */
export async function GET(req: Request, { params }: { params: Promise<{ mediaId: string }> }) {
  if (!readSession((await cookies()).get(COOKIE)?.value)) return new Response("Sign in first", { status: 401 });
  const { mediaId } = await params;
  const row = getDb()
    .prepare(
      `SELECT m.path, b.slug FROM media m JOIN versions v ON v.id = m.version_id
       JOIN posts p ON p.id = v.post_id JOIN brands b ON b.id = p.brand_id WHERE m.id = ?`,
    )
    .get(Number(mediaId)) as { path: string; slug: string } | undefined;
  if (!row) return new Response("Not found", { status: 404 });

  const brand = brandBySlug(loadBrandConfig(), row.slug);
  const root = brand && brandRoot(brand);
  if (!root) return new Response("This brand's folder isn't set up on this machine", { status: 404 });

  const type = TYPES[path.extname(row.path).toLowerCase()];
  if (!type) return new Response("Unsupported file type", { status: 415 });
  const file = fileInBrand(root, row.path);
  if (!file) return new Response("File not found", { status: 404 });

  let stat: fs.Stats;
  try {
    stat = fs.statSync(/*turbopackIgnore: true*/ file);
  } catch {
    return new Response("File not found", { status: 404 });
  }

  // Pages put the file's tag in the URL (&v=). With the current tag the phone keeps the
  // file for good: a replaced file has a new tag, so a new URL. Without it (or with an old
  // tag), keep the short cache and let the phone revalidate with a 304.
  // Always "private": these sit behind sign-in, so Cloudflare must never keep a copy.
  const tag = fileTag(stat);
  const etag = `W/"${tag}"`;
  const pinned = new URL(req.url).searchParams.get("v") === tag;
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": pinned ? "private, max-age=31536000, immutable" : "private, max-age=300",
    ETag: etag,
    "Last-Modified": stat.mtime.toUTCString(),
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

  // ?w=240 or ?w=1080: a smaller WebP copy of a still image, made once and kept on disk.
  // The originals are full-size exports (often 1 MB or more), far too heavy for a phone list.
  const w = Number(new URL(req.url).searchParams.get("w"));
  if (RESIZE_WIDTHS.includes(w) && type.startsWith("image/") && type !== "image/gif") {
    try {
      const copy = await resizedCopy(file, w, etag);
      const body = Readable.toWeb(fs.createReadStream(/*turbopackIgnore: true*/ copy.path)) as ReadableStream;
      return new Response(body, {
        headers: { ...headers, "Content-Type": "image/webp", "Content-Length": String(copy.bytes), "Accept-Ranges": "none" },
      });
    } catch {
      // Fall through to the original if the copy can't be made.
    }
  }

  // Range requests, so videos can seek on a phone.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, stat.size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${stat.size}` } });
    const stream = Readable.toWeb(fs.createReadStream(/*turbopackIgnore: true*/ file, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(fs.createReadStream(/*turbopackIgnore: true*/ file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, "Content-Length": String(stat.size) } });
}
