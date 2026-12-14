import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { loadBrandConfig, syncBrands, type BrandConfig } from "@/lib/brands";
import { decide } from "@/lib/review";
import { submitPost } from "@/lib/maker";
import { awaitingConfirm, cleared, confirmPost, retryPost, runPublisher, stopPost } from "@/lib/publish";
import { PostizRefused, type CreatePostInput, type PostizApi, type PostizIntegration, type PostizPost } from "@/lib/postiz";

const FIX = path.join(__dirname, "fixtures");
// 09:00 in Manila on Fri 20 Nov 2026.
const NOW = new Date("2026-11-20T01:00:00Z");
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
let db: DB;
let brands: BrandConfig[];
let api: FakePostiz;

class FakePostiz implements PostizApi {
  created: (CreatePostInput & { id: string })[] = [];
  deleted: string[] = [];
  uploads: string[] = [];
  states = new Map<string, string>();
  failNext: Error | null = null;
  list: PostizIntegration[] = [
    { id: "cmvrr6ug40012ny8jsos3rza4", name: "Andar", identifier: "facebook" },
    { id: "cmvrruy9s0016ny8jbg4d5xyc", name: "Andar", identifier: "instagram", profile: "made.to.andar" },
    { id: "cmvq6kfww0001mi8f8d2exoxu", name: "Nest Workspaces", identifier: "facebook" },
    { id: "cmvq6cq5i0001o48p7tqo8isy", name: "Nest Workspaces", identifier: "instagram" },
  ];
  async integrations() {
    return this.list;
  }
  async upload(file: string) {
    this.uploads.push(file);
    return { id: `m${this.uploads.length}`, path: `https://media.example/${path.basename(file)}` };
  }
  async createPost(input: CreatePostInput) {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    const id = `pz${this.created.length + 1}`;
    this.created.push({ ...input, id });
    this.states.set(id, "QUEUE");
    return id;
  }
  async listPosts(): Promise<PostizPost[]> {
    return this.created.filter((c) => !this.deleted.includes(c.id)).map((c) => ({ id: c.id, state: this.states.get(c.id)! }));
  }
  async deletePost(id: string) {
    this.deleted.push(id);
  }
}

const withPublishing = (b: BrandConfig[], slug: string): BrandConfig[] =>
  b.map((x) => (x.slug === slug ? { ...x, publishing: "pinch" as const } : x));

function newPost(over: Record<string, unknown> = {}) {
  return submitPost(
    db,
    brands,
    {
      brand: "andar",
      externalId: "A40",
      date: "2026-11-20",
      time: "12:00",
      title: "Workshop open day",
      caption: "Come see the workshop.",
      media: [
        { part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" },
        { part: "feed", path: "Posts/Test/feed/a29 2 - feed.png" },
        { part: "story", path: "Posts/Test/stories/a30 - story.png" },
      ],
      ...over,
    },
    { maker: "ac", root: (b) => path.join(FIX, b.slug), now: NOW },
  );
}
const versionOf = (id: number) => (db.prepare("SELECT current_version_id AS v FROM posts WHERE id = ?").get(id) as any).v as number;
const stateOf = (id: number) => (db.prepare("SELECT state FROM posts WHERE id = ?").get(id) as any).state as string;
const approve = (id: number) => decide(db, id, "approve", { actor: "nath", versionId: versionOf(id), now: NOW });
const confirm = (id: number, now = NOW) => confirmPost(db, id, { actor: "nath", versionId: versionOf(id), brands, now });
const run = (now = later(1), dryRun = false) => runPublisher(db, { postiz: api }, { brands, now, dryRun });

beforeEach(() => {
  process.env.PINCH_ANDAR_ROOT = path.join(FIX, "andar");
  process.env.PINCH_NEST_ROOT = path.join(FIX, "nest");
  db = openDb(":memory:");
  brands = withPublishing(loadBrandConfig(), "andar");
  syncBrands(db, brands);
  api = new FakePostiz();
});

describe("the two yeses", () => {
  it("sends nothing with only the content yes", async () => {
    const { id } = newPost();
    approve(id);
    expect(cleared(db, id, brands)).toBe(false);
    await run();
    expect(api.created).toHaveLength(0);
    expect(awaitingConfirm(db, brands, NOW).map((p) => p.id)).toEqual([id]);
  });

  it("won't confirm without a Pinch yes, on another day, or for an old version", () => {
    const { id } = newPost();
    expect(() => confirm(id)).toThrow(/Can't confirm a post that is review/);
    approve(id);
    expect(() => confirm(id, new Date("2026-11-19T01:00:00Z"))).toThrow(/only on the day/);
    expect(() => confirmPost(db, id, { actor: "nath", versionId: 999, brands, now: NOW })).toThrow(/newer version/);
  });

  it("won't confirm for a page still on the old pipeline", () => {
    brands = loadBrandConfig().map((b) => ({ ...b, publishing: "legacy" as const }));
    const { id } = newPost();
    approve(id);
    expect(() => confirm(id)).toThrow(/old pipeline/);
  });

  it("an imported 'ready' post (the importer's yes) is never sent", async () => {
    const { id } = newPost();
    db.prepare("UPDATE posts SET state = 'approved' WHERE id = ?").run(id);
    expect(() => confirm(id)).toThrow(/Approve this version first/);
    await run();
    expect(api.created).toHaveLength(0);
  });
});

describe("publishing", () => {
  it("sends a confirmed post to each of its own brand's channels, once", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await run();
    expect(s.failed).toEqual([]);
    // Carousel to FB and IG, story to IG only.
    expect(api.created.map((c) => [c.integrationId, c.settings?.post_type ?? null, c.media.length])).toEqual([
      ["cmvrr6ug40012ny8jsos3rza4", null, 2],
      ["cmvrruy9s0016ny8jbg4d5xyc", "post", 2],
      ["cmvrruy9s0016ny8jbg4d5xyc", "story", 1],
    ]);
    expect(api.created[0]).toMatchObject({ type: "schedule", date: "2026-11-20T04:00:00.000Z", content: "Come see the workshop." });
    expect(api.uploads).toHaveLength(3); // each file uploaded once, reused across channels
    expect(stateOf(id)).toBe("scheduled");

    await run(later(2));
    expect(api.created).toHaveLength(3); // never twice
  });

  it("a missed slot goes out a couple of minutes after the confirm", async () => {
    const { id } = newPost({ time: "08:00" });
    approve(id);
    confirm(id);
    await run(later(1));
    expect(api.created[0].date).toBe(new Date(later(3)).toISOString());
  });

  it("follows Postiz to Posted, or Failed", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run();
    for (const c of api.created) api.states.set(c.id, "PUBLISHED");
    await run(later(200));
    expect(stateOf(id)).toBe("published");

    const b = newPost({ externalId: "A41" });
    approve(b.id);
    confirm(b.id);
    await run();
    api.states.set("pz4", "ERROR");
    await run(later(200));
    expect(stateOf(b.id)).toBe("failed");
  });

  it("dry run sends nothing", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await run(later(1), true);
    expect(s.wouldSend).toHaveLength(3);
    expect(api.created).toHaveLength(0);
    expect(stateOf(id)).toBe("approved");
  });
});

describe("taking it back", () => {
  it("stop pulls it out of Postiz", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run();
    stopPost(db, id, { actor: "nath", now: later(5) });
    await run(later(6));
    expect(api.deleted.sort()).toEqual(["pz1", "pz2", "pz3"]);
    expect(stateOf(id)).toBe("held");
    // Approving again is not enough: it needs a fresh confirm.
    approve(id);
    await run(later(7));
    expect(api.created).toHaveLength(3);
  });

  it("undoing the confirm pulls it out too", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run(later(0.1));
    decide(db, id, "undo", { actor: "nath", now: later(0.2) });
    await run(later(0.3));
    expect(api.deleted).toHaveLength(3);
  });

  it("a new version needs both yeses again", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    newPost({ caption: "New words." }); // before the publisher ran
    approve(id);
    await run();
    expect(api.created).toHaveLength(0);
    confirm(id);
    await run(later(2));
    expect(api.created.map((c) => c.content)).toContain("New words.");
  });

  it("a change in the old queue after sending pulls it back out", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run();
    // What the importer does when the queue changes after a decision: new version, back to review.
    const v = db.prepare("INSERT INTO versions (post_id, number, caption, content_hash, created_by) VALUES (?, 2, 'x', 'h2', 'import') RETURNING id").get(id) as any;
    db.prepare("UPDATE posts SET current_version_id = ?, state = 'review' WHERE id = ?").run(v.id, id);
    await run(later(2));
    expect(api.deleted).toHaveLength(3);
  });
});

describe("safety checks", () => {
  it("refuses a Postiz channel that isn't the page it claims to be", async () => {
    api.list[1] = { ...api.list[1], name: "Nest Workspaces", profile: "nestworkspaces" };
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await run();
    expect(s.failed[0]).toMatch(/not "made.to.andar"/);
    expect(api.created).toHaveLength(0); // nothing half-sent
    expect(stateOf(id)).toBe("failed");
  });

  it("refuses a channel id configured for both brands", async () => {
    brands = brands.map((b) =>
      b.slug === "nest"
        ? { ...b, channels: b.channels.map((c) => (c.key === "nest-facebook" ? { ...c, postizIntegrationId: "cmvrr6ug40012ny8jsos3rza4" } : c)) }
        : b,
    );
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await run();
    expect(s.failed[0]).toMatch(/refusing to mix pages/);
    expect(api.created).toHaveLength(0);
  });

  it("refuses unfinished captions", async () => {
    const { id } = newPost({ caption: "Only [PRICE] today" });
    approve(id);
    confirm(id);
    expect((await run()).failed[0]).toMatch(/\[PRICE/);
    expect(api.created).toHaveLength(0);
  });

  it("a clear refusal can be retried; only the missing channels go again", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    api.failNext = new PostizRefused("Postiz said 400: bad", 400);
    await run();
    expect(stateOf(id)).toBe("failed");
    expect(api.created).toHaveLength(2);
    retryPost(db, id, { actor: "nath", brands, now: later(3) });
    await run(later(4));
    expect(api.created).toHaveLength(3);
    expect(api.deleted).toHaveLength(0);
    expect(stateOf(id)).toBe("scheduled");
  });

  it("an unclear failure (timeout) is never retried on its own", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    api.failNext = new Error("timeout");
    await run();
    await run(later(2));
    expect(api.created).toHaveLength(2);
    expect((db.prepare("SELECT state_reason AS r FROM posts WHERE id = ?").get(id) as any).r).toMatch(/interrupted; check Postiz/);
  });
});

describe("gate holes closed", () => {
  it("a confirm from an earlier day never sends a late post", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    api.failNext = new PostizRefused("Postiz said 400: bad", 400);
    await run();
    expect(api.created).toHaveLength(2);
    // Two days later Nath presses Try again: the old confirm must not send it.
    const twoDaysOn = new Date(NOW.getTime() + 2 * 86400_000);
    retryPost(db, id, { actor: "nath", brands, now: twoDaysOn });
    const s = await run(twoDaysOn);
    expect(api.created).toHaveLength(2);
    expect(stateOf(id)).toBe("failed");
    expect(s.failed.join()).toMatch(/day passed/);
  });

  it("a Stop pressed while files upload still wins", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    const upload = api.upload.bind(api);
    api.upload = async (file: string) => {
      if (api.uploads.length === 0) stopPost(db, id, { actor: "nath", now: NOW });
      return upload(file);
    };
    await run();
    expect(api.created).toHaveLength(0);
    expect(stateOf(id)).toBe("held");
  });

  it("undo never reverses a Stop", () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    stopPost(db, id, { actor: "nath", now: later(1) });
    expect(() => decide(db, id, "undo", { actor: "nath", now: later(1) })).toThrow(/Nothing to undo/);
    expect(stateOf(id)).toBe("held");
  });

  it("a Postiz read failure doesn't stop a Stop from reaching Postiz", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run();
    stopPost(db, id, { actor: "nath", now: later(2) });
    api.listPosts = async () => {
      throw new Error("Postiz is down");
    };
    const s = await run(later(3));
    expect(api.deleted).toEqual(["pz1", "pz2", "pz3"]);
    expect(s.failed.join()).toMatch(/Couldn't read back/);
  });

  it("an empty list from Postiz doesn't mark every job failed", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run();
    api.listPosts = async () => [];
    await run(later(3));
    expect(stateOf(id)).toBe("scheduled");
  });
});

describe("stop that comes too late", () => {
  it("a post that went live despite a Stop shows Posted, not On hold", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run();
    stopPost(db, id, { actor: "nath", now: later(2) });
    for (const k of api.states.keys()) api.states.set(k, "PUBLISHED");
    api.deletePost = async () => {
      throw new Error("Postiz is down");
    };
    await run(later(3));
    expect(stateOf(id)).toBe("published");
  });

  it("undoing a send-back never brings back a confirm", () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    decide(db, id, "revise", { actor: "nath", comment: "fix it", now: later(1) });
    expect(() => decide(db, id, "undo", { actor: "nath", now: later(1) })).toThrow(/approve and confirm it again/);
  });
});
