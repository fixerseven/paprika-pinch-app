import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { loadBrandConfig, syncBrands, type BrandConfig } from "@/lib/brands";
import { decide } from "@/lib/review";
import { submitPost } from "@/lib/maker";
import { confirmPost } from "@/lib/publish";
import { publishHealth, recordRun } from "@/lib/health";
import { sendAlerts } from "@/lib/alerts";
import { selfTest } from "@/lib/selftest";
import type { CreatePostInput, PostizApi } from "@/lib/postiz";

const FIX = path.join(__dirname, "fixtures");
const NOW = new Date("2026-11-20T01:00:00Z"); // 09:00 Manila
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
let db: DB;
let brands: BrandConfig[];

function approvedPost(over: Record<string, unknown> = {}) {
  const r = submitPost(
    db,
    brands,
    {
      brand: "andar",
      externalId: "A40",
      date: "2026-11-20",
      time: "12:00",
      title: "Open day",
      caption: "Come.",
      media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }],
      ...over,
    },
    { maker: "ac", root: (b) => path.join(FIX, b.slug), now: NOW },
  );
  const v = (db.prepare("SELECT current_version_id AS v FROM posts WHERE id = ?").get(r.id) as any).v;
  decide(db, r.id, "approve", { actor: "nath", versionId: v, now: NOW });
  return { id: r.id, v };
}

beforeEach(() => {
  db = openDb(":memory:");
  brands = loadBrandConfig().map((b) => (b.slug === "andar" ? { ...b, publishing: "pinch" as const } : b));
  syncBrands(db, brands);
});

describe("publish health", () => {
  it("is quiet while no page posts through Pinch", () => {
    const legacy = loadBrandConfig().map((b) => ({ ...b, publishing: "legacy" as const }));
    expect(publishHealth(db, legacy, NOW)).toEqual([]);
  });

  it("notices a silent publisher and its errors", () => {
    expect(publishHealth(db, brands, NOW).map((i) => i.code)).toEqual(["publisher-silent"]);
    recordRun(db, { ok: true }, NOW);
    expect(publishHealth(db, brands, later(2))).toEqual([]);
    expect(publishHealth(db, brands, later(6)).map((i) => i.code)).toEqual(["publisher-silent"]);
    recordRun(db, { ok: false, error: "Postiz said 401" }, later(7));
    expect(publishHealth(db, brands, later(7)).map((i) => i.code)).toEqual(["publisher-error"]);
  });

  it("notices a confirm that didn't reach Postiz, a failed post, a missed confirm", () => {
    recordRun(db, { ok: true }, later(15));
    const a = approvedPost();
    confirmPost(db, a.id, { actor: "nath", versionId: a.v, brands, now: NOW });
    expect(publishHealth(db, brands, later(15)).map((i) => i.code)).toEqual(["post-stuck"]);
    db.prepare("UPDATE posts SET state = 'failed', state_reason = 'IG said no' WHERE id = ?").run(a.id);
    expect(publishHealth(db, brands, later(15))[0].text).toMatch(/A40 didn't go out: IG said no/);

    approvedPost({ externalId: "A41", time: "08:00" });
    expect(publishHealth(db, brands, later(15)).map((i) => i.code)).toContain("post-missed");
  });
});

describe("alerts", () => {
  it("sends each problem once, and again after it clears", async () => {
    const sent: string[] = [];
    const send = async (t: string) => void sent.push(t);
    const issue = [{ code: "post-failed" as const, postId: 7, text: "A40 didn't go out" }];
    await sendAlerts(db, issue, send, { link: (id) => `https://pinch/posts/${id}` });
    await sendAlerts(db, issue, send);
    expect(sent).toEqual(["Pinch: A40 didn't go out\nhttps://pinch/posts/7"]);
    await sendAlerts(db, [], send);
    await sendAlerts(db, issue, send);
    expect(sent).toHaveLength(2);
  });
});

describe("self-test", () => {
  it("creates a draft per channel, finds it, deletes it", async () => {
    const created: CreatePostInput[] = [];
    const deleted: string[] = [];
    const api: PostizApi = {
      integrations: async () => [
        { id: "cmvrr6ug40012ny8jsos3rza4", name: "Andar", identifier: "facebook" },
        { id: "cmvrruy9s0016ny8jbg4d5xyc", name: "made.to.andar", identifier: "instagram" },
      ],
      upload: async () => ({ id: "m1", path: "https://media/x.png" }),
      createPost: async (i) => (created.push(i), `d${created.length}`),
      listPosts: async () => created.map((_, n) => ({ id: `d${n + 1}`, state: "DRAFT" })),
      deletePost: async (id) => void deleted.push(id),
    };
    const r = await selfTest(api, brands, { only: ["andar"], now: NOW });
    expect(r.map((x) => [x.key, x.ok])).toEqual([
      ["andar-facebook", true],
      ["andar-instagram", true],
    ]);
    expect(created.every((c) => c.type === "draft")).toBe(true);
    expect(deleted).toEqual(["d1", "d2"]);
  });
});
