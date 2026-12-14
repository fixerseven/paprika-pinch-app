import path from "node:path";
import type { BrandConfig } from "./brands";
import { integrationProblem } from "./publish";
import type { PostizApi } from "./postiz";

/**
 * A full round-trip through Postiz for each channel, without publishing:
 * upload a plain test image, create a DRAFT 30 days out (drafts never go
 * out), check Postiz lists it, then delete it.
 */
export async function selfTest(
  api: PostizApi,
  brands: BrandConfig[],
  opts: { only?: string[]; image?: string; now?: Date } = {},
): Promise<{ key: string; ok: boolean; detail: string }[]> {
  const now = opts.now ?? new Date();
  const image = opts.image ?? path.join(process.cwd(), "scripts", "selftest.png");
  const live = new Map((await api.integrations()).map((i) => [i.id, i]));
  const out: { key: string; ok: boolean; detail: string }[] = [];
  let media: { id: string; path: string } | null = null;

  for (const b of brands) {
    if (opts.only?.length && !opts.only.includes(b.slug)) continue;
    for (const c of b.channels) {
      if (c.active === false) continue;
      // A page still on the old pipeline may not have its Postiz ids yet.
      if (!c.postizIntegrationId && b.publishing !== "pinch") continue;
      const target = { key: c.key, platform: c.platform, name: c.name, integrationId: c.postizIntegrationId };
      const problem = integrationProblem(target, b.slug, brands, live);
      if (problem) {
        out.push({ key: c.key, ok: false, detail: problem });
        continue;
      }
      // A minute past midnight UTC, 30 days out, so it never sits near a real slot.
      const day = new Date(now.getTime() + 30 * 86400_000);
      const date = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 0, 1)).toISOString();
      let id: string | null = null;
      try {
        media ??= await api.upload(image);
        id = await api.createPost({
          type: "draft",
          date,
          integrationId: c.postizIntegrationId!,
          content: "Pinch self-test. This draft is deleted straight away.",
          media: [media],
          settings: c.platform === "instagram" ? { post_type: "post" } : undefined,
        });
        const found = (await api.listPosts(new Date(Date.parse(date) - 86400_000).toISOString(), new Date(Date.parse(date) + 86400_000).toISOString())).find(
          (p) => p.id === id,
        );
        out.push({ key: c.key, ok: !!found, detail: found ? `(draft ${id}, state ${found.state})` : `draft ${id} was created but Postiz doesn't list it` });
      } catch (e) {
        out.push({ key: c.key, ok: false, detail: (e as Error).message });
      } finally {
        if (id) {
          try {
            await api.deletePost(id);
          } catch (e) {
            out.push({ key: c.key, ok: false, detail: `couldn't delete test draft ${id}: ${(e as Error).message}; delete it in Postiz` });
          }
        }
      }
    }
  }
  return out;
}
