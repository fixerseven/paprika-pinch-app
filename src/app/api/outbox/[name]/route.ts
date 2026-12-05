import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { outboxDir, verifyOutboxLink } from "@/lib/outbox";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".mp4": "video/mp4", ".mov": "video/quicktime" };

/**
 * Files Instagram fetches while Pinch posts. Only outbox copies, only with a
 * valid signed link that hasn't expired. No sign-in, because Meta's servers
 * fetch it; nothing else in Pinch is reachable this way.
 */
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const u = new URL(req.url);
  if (!verifyOutboxLink(name, u.searchParams.get("e"), u.searchParams.get("s"))) return new Response("Not found", { status: 404 });
  const file = path.join(outboxDir(), name);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(/*turbopackIgnore: true*/ file);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const headers = {
    "Content-Type": TYPES[path.extname(name)] ?? "application/octet-stream",
    "Content-Length": String(stat.size),
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex",
  };
  if (req.method === "HEAD") return new Response(null, { headers });
  return new Response(Readable.toWeb(fs.createReadStream(/*turbopackIgnore: true*/ file)) as ReadableStream, { headers });
}

export { GET as HEAD };
