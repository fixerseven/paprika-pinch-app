import type { DB } from "./db";
import type { Part } from "./import/queue";

/**
 * Which of a brand's active channels each part goes to.
 * Postiz can't post Facebook stories, so through Postiz a story only targets
 * Instagram; a Facebook channel on Pinch's own engine takes stories too.
 * Feed posts and reels also go to LinkedIn on pages that have it (Paprika).
 * Only the brand's own channels are ever returned.
 */
export function targetsFor(db: DB, brandId: number, parts: Part[]): { channelId: number; part: Part }[] {
  const channels = db
    .prepare("SELECT id, platform, provider FROM channels WHERE brand_id = ? AND active = 1")
    .all(brandId) as { id: number; platform: string; provider: string }[];
  const out: { channelId: number; part: Part }[] = [];
  for (const part of parts) {
    for (const c of channels) {
      const takes =
        c.platform === "instagram" ||
        (c.platform === "linkedin" && part !== "story") ||
        (c.platform === "facebook" && (part !== "story" || c.provider === "meta"));
      if (takes) out.push({ channelId: c.id, part });
    }
  }
  return out;
}
