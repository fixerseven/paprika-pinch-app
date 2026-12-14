import path from "node:path";
import type { DB } from "../db";
import type { BrandConfig } from "../brands";
import { getCredential } from "./credentials";
import type { Graph } from "./graph";
import type { PublicFiles } from "../mediaPrep";
import type { DirectProvider } from "../providers/types";

/**
 * A round-trip through Meta for each connected channel, without posting anything:
 * - Facebook: upload the test image as an unpublished photo (never shown), then delete it.
 * - Instagram: make a container from the test image through the outbox link (this proves
 *   Instagram can fetch files from PINCH_PUBLIC_URL), wait until it's ready, and never publish it
 *   (unpublished containers expire on their own within 24 hours).
 */
export async function metaSelfTest(
  db: DB,
  graph: Graph,
  provider: DirectProvider,
  files: PublicFiles,
  brands: BrandConfig[],
  opts: { only?: string[]; image?: string; pollMs?: number } = {},
): Promise<{ key: string; ok: boolean; detail: string }[]> {
  const image = opts.image ?? path.join(process.cwd(), "scripts", "selftest.png");
  const out: { key: string; ok: boolean; detail: string }[] = [];
  for (const b of brands) {
    if (opts.only?.length && !opts.only.includes(b.slug)) continue;
    for (const c of b.channels) {
      if (c.active === false || (c.platform !== "facebook" && c.platform !== "instagram")) continue;
      const ch = db.prepare("SELECT id FROM channels WHERE key = ?").get(c.key) as { id: number } | undefined;
      const cred = ch && getCredential(db, ch.id, "meta");
      if (!ch || !cred) {
        out.push({ key: c.key, ok: false, detail: "not connected to Pinch's own engine yet" });
        continue;
      }
      try {
        const problem = await provider.checkChannel({ channelId: ch.id, key: c.key, platform: c.platform, name: c.name });
        if (problem) {
          out.push({ key: c.key, ok: false, detail: problem });
          continue;
        }
        const token = cred.token!;
        if (c.platform === "facebook") {
          const r = await graph.post(`${cred.accountId}/photos`, { published: false }, token, { field: "source", path: image });
          await graph.post(String(r.id), { method: "delete" }, token);
          out.push({ key: c.key, ok: true, detail: `(unpublished photo ${r.id} uploaded and deleted)` });
        } else {
          const url = await files.link(image, { jpeg: true });
          const r = await graph.post(`${cred.accountId}/media`, { image_url: url }, token);
          let status = "";
          for (let i = 0; i < 12; i++) {
            status = (await graph.get(String(r.id), { fields: "status_code" }, token))?.status_code ?? "";
            if (status !== "IN_PROGRESS") break;
            await new Promise((res) => setTimeout(res, opts.pollMs ?? 5000));
          }
          out.push({
            key: c.key,
            ok: status === "FINISHED",
            detail: status === "FINISHED" ? `(container ${r.id} ready; not published)` : `container ${r.id} is ${status || "unknown"}; Instagram may not reach ${new URL(url).host}`,
          });
        }
      } catch (e) {
        out.push({ key: c.key, ok: false, detail: (e as Error).message });
      }
    }
  }
  return out;
}
