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

describe("watchdog and morning nudge", () => {
  it("the importer says once when the publisher goes quiet, and again only after it ran", async () => {
    const { watchPublisher } = await import("@/lib/alerts");
    const sent: string[] = [];
    const send = async (t: string) => void sent.push(t);
    recordRun(db, { ok: true }, NOW);
    await watchPublisher(db, publishHealth(db, brands, later(2)), send, later(2));
    expect(sent).toEqual([]);
    await watchPublisher(db, publishHealth(db, brands, later(10)), send, later(10));
    await watchPublisher(db, publishHealth(db, brands, later(25)), send, later(25));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/hasn't run since 01:00 UTC\. Confirmed posts won't go out/);
    recordRun(db, { ok: true }, later(30));
    await watchPublisher(db, publishHealth(db, brands, later(31)), send, later(31));
    await watchPublisher(db, publishHealth(db, brands, later(45)), send, later(45));
    expect(sent).toHaveLength(2);
  });

  it("nudges once between 08:00 and noon when posts wait for today's confirm", async () => {
    const { morningNudge } = await import("@/lib/alerts");
    const sent: string[] = [];
    const send = async (t: string) => void sent.push(t);
    const waiting = [
      { localDate: "2026-11-20", localTime: "12:00", brandName: "Andar" },
      { localDate: "2026-11-20", localTime: "19:00", brandName: "Andar" },
    ];
    const day = { today: "2026-11-20", base: "https://pinch/" };
    expect(await morningNudge(db, waiting, send, { ...day, hour: 7 })).toBeNull();
    expect(await morningNudge(db, waiting, send, { ...day, hour: 8 })).toBe(
      "Pinch: 2 posts go out today and need your confirm (12:00 Andar, 19:00 Andar).\nhttps://pinch/today",
    );
    expect(await morningNudge(db, waiting, send, { ...day, hour: 9 })).toBeNull();
    expect(sent).toHaveLength(1);
    // Next day: nothing waiting, nothing sent, and not again that day.
    expect(await morningNudge(db, [], send, { today: "2026-11-21", hour: 8 })).toBeNull();
    expect(await morningNudge(db, waiting.map((w) => ({ ...w, localDate: "2026-11-21" })), send, { today: "2026-11-21", hour: 9 })).toBeNull();
    // Too late in the day to nudge.
    expect(await morningNudge(db, waiting.map((w) => ({ ...w, localDate: "2026-11-22" })), send, { today: "2026-11-22", hour: 15 })).toBeNull();
    expect(sent).toHaveLength(1);
  });
});

describe("public health endpoint", () => {
  it("says only whether the publisher runs, and is quiet with no page on Pinch", async () => {
    const { liveness } = await import("@/lib/health");
    const legacy = loadBrandConfig().map((b) => ({ ...b, publishing: "legacy" as const }));
    expect(liveness(db, legacy, NOW)).toEqual({ ok: true, publisher: "off" });
    expect(liveness(db, brands, NOW)).toEqual({ ok: false, publisher: "silent" });
    recordRun(db, { ok: true }, NOW);
    expect(liveness(db, brands, later(2))).toEqual({ ok: true, publisher: "ok" });
  });
});

describe("captions the importer couldn't read", () => {
  it("shows one line per brand until the file can be read again", () => {
    const id = (db.prepare("SELECT id FROM brands WHERE slug = 'andar'").get() as { id: number }).id;
    const run = (w: string[]) =>
      db.prepare("INSERT INTO import_runs (brand_id, started_at, warnings) VALUES (?, ?, ?)").run(id, NOW.toISOString(), JSON.stringify(w));
    run(["caption file couldn't be read for 33 posts (A01, A02, A03 … A33); kept the current versions."]);
    const hit = publishHealth(db, brands, NOW).filter((i) => i.code === "captions-unreadable");
    expect(hit).toHaveLength(1);
    expect(hit[0].text).toMatch(/33 posts/);
    run([]);
    expect(publishHealth(db, brands, NOW).some((i) => i.code === "captions-unreadable")).toBe(false);
  });
});

