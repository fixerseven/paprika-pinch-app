import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { loadBrandConfig, syncBrands, type BrandConfig } from "@/lib/brands";
import { decide } from "@/lib/review";
import { submitPost } from "@/lib/maker";
import { confirmPost, retryPost, runPublisher, stopPost } from "@/lib/publish";
import { publishHealth } from "@/lib/health";
import { MetaProvider } from "@/lib/providers/meta";
import { GraphError, explainGraphError, type Graph, type Params } from "@/lib/meta/graph";
import { saveCredential, getCredential } from "@/lib/meta/credentials";
import { matchChannels, connectFromUserToken, checkState, makeState, type MetaPage } from "@/lib/meta/connect";
import { seal, unseal } from "@/lib/secrets";
import { signOutboxLink, verifyOutboxLink } from "@/lib/outbox";
import { OutboxFiles, type PublicFiles } from "@/lib/mediaPrep";
import { channelIssues } from "@/lib/queries";
import { targetsFor } from "@/lib/targets";

const FIX = path.join(__dirname, "fixtures");
// 09:00 in Manila on Fri 20 Nov 2026; the post's slot is 12:00 (04:00Z).
const NOW = new Date("2026-11-20T01:00:00Z");
const SLOT = new Date("2026-11-20T04:00:00Z");
const at = (minFromSlot: number) => new Date(SLOT.getTime() + minFromSlot * 60_000);

const PAGE = { andar: "1001", nest: "2001" };
const IG = { andar: "17841001", nest: "17841002" };

/** A fake Graph API: records every call, keeps container and video states. */
class FakeGraph implements Graph {
  calls: { method: string; node: string; params: Params; file?: string }[] = [];
  containers = new Map<string, { status: string; params: Params }>();
  published: { node: string; params: Params }[] = [];
  names: Record<string, any> = {
    [PAGE.andar]: { id: PAGE.andar, name: "Andar" },
    [PAGE.nest]: { id: PAGE.nest, name: "Nest Workspaces" },
    [IG.andar]: { id: IG.andar, username: "made.to.andar", name: "Andar" },
    [IG.nest]: { id: IG.nest, username: "nestworkspaces", name: "Nest Workspaces" },
  };
  /** Next call to this node throws this. */
  failOn = new Map<string, Error>();
  /** media_publish "times out" after Instagram did publish. */
  publishTimesOutAfterPosting = false;
  /** media_publish "times out" before Instagram published. */
  publishTimesOutBeforePosting = false;
  containerStartsInProgress = false;
  private n = 0;
  private id = (p: string) => `${p}${++this.n}`;

  async get(node: string, params: Params, _token?: string) {
    this.calls.push({ method: "GET", node, params });
    const fail = this.failOn.get(node);
    if (fail) {
      this.failOn.delete(node);
      throw fail;
    }
    if (node.endsWith("/content_publishing_limit")) return { data: [{ quota_usage: 2, config: { quota_total: 100 } }] };
    if (this.names[node]) return this.names[node];
    const c = this.containers.get(node);
    if (c) {
      const s = c.status;
      if (s === "IN_PROGRESS") c.status = "FINISHED"; // ready on the next look
      return { status_code: s };
    }
    if (String(params.fields).includes("permalink")) return { permalink: `https://www.instagram.com/p/${node}/`, permalink_url: `/${node}` };
    if (node.endsWith("/published_posts")) return { data: [] };
    return {};
  }

  async post(node: string, params: Params, _token: string, file?: { field: string; path: string }) {
    this.calls.push({ method: "POST", node, params, file: file?.path });
    const fail = this.failOn.get(node);
    if (fail) {
      this.failOn.delete(node);
      throw fail;
    }
    if (node.endsWith("/media")) {
      const id = this.id("c");
      this.containers.set(id, { status: this.containerStartsInProgress ? "IN_PROGRESS" : "FINISHED", params });
      return { id };
    }
    if (node.endsWith("/media_publish")) {
      const c = this.containers.get(String(params.creation_id))!;
      if (this.publishTimesOutBeforePosting) {
        this.publishTimesOutBeforePosting = false;
        throw new Error("The operation was aborted due to timeout");
      }
      c.status = "PUBLISHED";
      this.published.push({ node, params });
      if (this.publishTimesOutAfterPosting) {
        this.publishTimesOutAfterPosting = false;
        throw new Error("The operation was aborted due to timeout");
      }
      return { id: this.id("m") };
    }
    if (node.endsWith("/photos")) {
      const id = this.id("ph");
      if (params.published === true || params.published === "true") this.published.push({ node, params });
      return { id, post_id: `${node.split("/")[0]}_${id}` };
    }
    if (node.endsWith("/feed") || node.endsWith("/photo_stories")) {
      this.published.push({ node, params });
      return { id: this.id("post"), post_id: this.id("post") };
    }
    if (node.endsWith("/video_reels") || node.endsWith("/video_stories")) {
      if (params.upload_phase === "start") {
        const id = this.id("v");
        return { video_id: id, upload_url: `https://rupload.facebook.com/video-upload/v27.0/${id}` };
      }
      this.published.push({ node, params });
      return { success: true, post_id: this.id("post") };
    }
    return { success: true };
  }

  async upload(url: string, file: string) {
    this.calls.push({ method: "UPLOAD", node: url, params: {}, file });
    return { success: true };
  }
}

class FakeFiles implements PublicFiles {
  links: string[] = [];
  async link(file: string, opts: { jpeg: boolean }) {
    const u = `https://pinch.test/api/outbox/${path.basename(file)}${opts.jpeg ? ".jpg" : ""}`;
    this.links.push(u);
    return u;
  }
}

let db: DB;
let brands: BrandConfig[];
let graph: FakeGraph;
let files: FakeFiles;
let meta: MetaProvider;
let root: string;

/** Andar on Pinch's own engine for both channels (or as given). */
function onMeta(b: BrandConfig[], keys = ["andar-facebook", "andar-instagram"]): BrandConfig[] {
  return b.map((x) =>
    x.slug === "andar"
      ? { ...x, publishing: "pinch" as const, channels: x.channels.map((c) => (keys.includes(c.key) ? { ...c, provider: "meta" as const } : c)) }
      : x,
  );
}

const chanId = (key: string) => (db.prepare("SELECT id FROM channels WHERE key = ?").get(key) as { id: number }).id;
function connect(key: string, accountId: string, accountName: string, pageId: string) {
  saveCredential(db, { channelId: chanId(key), accountId, accountName, pageId, token: `tok-${key}`, by: "nath" });
}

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
      caption: "Come see the workshop. #andar",
      media: [
        { part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" },
        { part: "feed", path: "Posts/Test/feed/a29 2 - feed.png" },
        { part: "story", path: "Posts/Test/stories/a30 - story.png" },
      ],
      ...over,
    },
    { maker: "ac", root: () => root, now: NOW },
  );
}
const versionOf = (id: number) => (db.prepare("SELECT current_version_id AS v FROM posts WHERE id = ?").get(id) as any).v as number;
const stateOf = (id: number) => db.prepare("SELECT state, state_reason FROM posts WHERE id = ?").get(id) as { state: string; state_reason: string };
const jobs = (id: number) =>
  db.prepare("SELECT j.*, c.key FROM publish_jobs j JOIN channels c ON c.id = j.channel_id WHERE post_id = ? ORDER BY j.id").all(id) as any[];
const approve = (id: number) => decide(db, id, "approve", { actor: "nath", versionId: versionOf(id), now: NOW });
const confirm = (id: number, now = NOW) => confirmPost(db, id, { actor: "nath", versionId: versionOf(id), brands, now });
const run = (now: Date, dryRun = false) => runPublisher(db, { meta }, { brands, now, dryRun });

beforeAll(async () => {
  // A copy of the Andar fixtures, plus a too-wide image and a video.
  root = fs.mkdtempSync(path.join(os.tmpdir(), "pinch-meta-"));
  fs.cpSync(path.join(FIX, "andar"), root, { recursive: true });
  await sharp({ create: { width: 300, height: 100, channels: 3, background: "#ccc" } }).png().toFile(path.join(root, "Posts/Test/feed/wide.png"));
});

beforeEach(() => {
  process.env.PINCH_SECRET = "test-secret-0123456789abcdef";
  process.env.PINCH_ANDAR_ROOT = root;
  process.env.PINCH_NEST_ROOT = path.join(FIX, "nest");
  db = openDb(":memory:");
  brands = onMeta(loadBrandConfig());
  syncBrands(db, brands);
  graph = new FakeGraph();
  files = new FakeFiles();
  meta = new MetaProvider(db, graph, files, { pollMs: 0 });
  connect("andar-facebook", PAGE.andar, "Andar", PAGE.andar);
  connect("andar-instagram", IG.andar, "made.to.andar", PAGE.andar);
});

describe("Pinch's own engine: the happy path", () => {
  it("sends Facebook stories too, once the page is on Pinch's engine", () => {
    const andar = (db.prepare("SELECT id FROM brands WHERE slug = 'andar'").get() as { id: number }).id;
    const keys = targetsFor(db, andar, ["story"]).map((t) => t.channelId);
    expect(keys.sort()).toEqual([chanId("andar-facebook"), chanId("andar-instagram")].sort());
  });

  it("waits, prepares 30 minutes ahead (nothing public), posts at the slot, once", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    expect(stateOf(id).state_reason).toMatch(/Pinch posts it at 12:00/);

    await run(at(-60));
    expect(jobs(id)).toHaveLength(0); // too early
    expect(graph.calls.filter((c) => c.method === "POST")).toHaveLength(0);

    await run(at(-20));
    expect(jobs(id).map((j) => [j.key, j.part, j.status, j.stage])).toEqual([
      ["andar-facebook", "feed", "sending", "prepared"],
      ["andar-instagram", "feed", "sending", "prepared"],
      ["andar-facebook", "story", "sending", "prepared"],
      ["andar-instagram", "story", "sending", "prepared"],
    ]);
    expect(graph.published).toHaveLength(0); // nothing public before the slot
    // Facebook photos went up unpublished; Instagram got a carousel (2 children) and a story container.
    expect(graph.calls.filter((c) => c.node === `${PAGE.andar}/photos`).every((c) => c.params.published === false)).toBe(true);
    const igMedia = graph.calls.filter((c) => c.node === `${IG.andar}/media`).map((c) => c.params);
    expect(igMedia.map((p) => p.media_type ?? (p.is_carousel_item ? "child" : "IMAGE"))).toEqual(["child", "child", "CAROUSEL", "STORIES"]);
    expect(igMedia[2]).toMatchObject({ caption: "Come see the workshop. #andar" });
    expect(igMedia[3].caption).toBeUndefined(); // stories go uncaptioned
    expect(files.links.every((u) => u.endsWith(".jpg"))).toBe(true); // JPEG for Instagram

    await run(at(0));
    expect(jobs(id).every((j) => j.status === "published")).toBe(true);
    expect(stateOf(id).state).toBe("published");
    expect(graph.published.map((p) => p.node)).toEqual([`${PAGE.andar}/feed`, `${IG.andar}/media_publish`, `${PAGE.andar}/photo_stories`, `${IG.andar}/media_publish`]);
    const fb = graph.published[0].params;
    expect(fb.message).toBe("Come see the workshop. #andar");
    expect(Object.keys(fb).filter((k) => k.startsWith("attached_media"))).toHaveLength(2);
    expect(jobs(id)[1].release_url).toMatch(/^https:\/\/www\.instagram\.com\/p\//);
    expect(jobs(id)[0].release_url).toMatch(/^https:\/\/www\.facebook\.com\//);

    await run(at(2));
    expect(graph.published).toHaveLength(4); // never twice
  });

  it("a single photo goes to Facebook in one call at the slot; a reel goes through video_reels", async () => {
    const { id } = newPost({
      media: [
        { part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" },
        { part: "reel", path: "Posts/Test/reels/a30 - reel.mp4" },
      ],
    });
    approve(id);
    confirm(id);
    await run(at(-10));
    await run(at(0));
    expect(stateOf(id).state).toBe("published");
    const fbPhoto = graph.published.find((p) => p.node === `${PAGE.andar}/photos`)!;
    expect(fbPhoto.params).toMatchObject({ message: "Come see the workshop. #andar", published: true });
    const reel = graph.published.find((p) => p.node === `${PAGE.andar}/video_reels`)!;
    expect(reel.params).toMatchObject({ upload_phase: "finish", video_state: "PUBLISHED" });
    expect(graph.calls.some((c) => c.method === "UPLOAD")).toBe(true);
    const igReel = graph.calls.find((c) => c.node === `${IG.andar}/media` && c.params.media_type === "REELS")!;
    expect(igReel.params.video_url).toMatch(/reel\.mp4$/); // videos aren't converted
  });

  it("a missed slot goes out on the next run after the confirm", async () => {
    const { id } = newPost({ time: "08:00" });
    approve(id);
    confirm(id, at(30));
    await run(at(31));
    expect(stateOf(id).state).toBe("published");
  });

  it("a slow Instagram video carries on next run instead of blocking", async () => {
    graph.containerStartsInProgress = true;
    const m = new MetaProvider(db, graph, files, { pollMs: 0 });
    // Only one look per run: make the poll budget tiny by checking a container that stays IN_PROGRESS.
    const { id } = newPost({ media: [{ part: "reel", path: "Posts/Test/reels/a30 - reel.mp4" }] });
    approve(id);
    confirm(id);
    await runPublisher(db, { meta: m }, { brands, now: at(-10) });
    expect(jobs(id).find((j) => j.key === "andar-instagram").stage).toBe("prepared"); // became FINISHED on a later look
    await runPublisher(db, { meta: m }, { brands, now: at(0) });
    expect(stateOf(id).state).toBe("published");
  });

  it("dry run says what it would do and touches nothing", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await run(at(-10), true);
    expect(s.wouldSend).toHaveLength(4);
    expect(s.wouldSend[0]).toMatch(/Pinch posts it/);
    expect(jobs(id)).toHaveLength(0);
    expect(graph.calls.filter((c) => c.method !== "GET")).toHaveLength(0);
  });
});

describe("taking it back", () => {
  it("stop before the slot drops the prepared jobs; nothing is posted", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run(at(-20));
    stopPost(db, id, { actor: "nath", now: at(-5) });
    const s = await run(at(0));
    expect(s.pulled.filter((x) => x.startsWith("DROPPED"))).toHaveLength(4);
    expect(graph.published).toHaveLength(0);
    expect(jobs(id).every((j) => j.status === "cancelled")).toBe(true);
    expect(stateOf(id).state).toBe("held");
  });

  it("a new version before the slot needs both yeses again", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    await run(at(-20));
    newPost({ caption: "New words." });
    await run(at(0));
    expect(graph.published).toHaveLength(0);
  });
});

describe("never twice, never lost", () => {
  it("an unanswered Instagram publish is settled by asking Instagram, not by posting again", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    graph.publishTimesOutAfterPosting = true;
    const s = await run(at(0));
    expect(s.failed.some((x) => /checking with the network/.test(x))).toBe(true);
    expect(stateOf(id).state).toBe("approved"); // not failed yet: Pinch is asking
    await run(at(1));
    expect(graph.published.filter((p) => p.node.endsWith("media_publish"))).toHaveLength(1);
    expect(jobs(id).find((j) => j.key === "andar-instagram").status).toBe("published");
    expect(stateOf(id).state).toBe("published");
  });

  it("when Instagram didn't post it, the job fails cleanly and Try again sends it once", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    graph.publishTimesOutBeforePosting = true;
    await run(at(0));
    // Within the grace period a FINISHED container may still be a lagging publish: not failed yet.
    await run(at(1));
    expect(jobs(id).find((j) => j.key === "andar-instagram")).toMatchObject({ status: "sending", stage: "publishing" });
    await run(at(16));
    expect(jobs(id).find((j) => j.key === "andar-instagram")).toMatchObject({ status: "failed" });
    expect(stateOf(id).state).toBe("failed");
    retryPost(db, id, { actor: "nath", brands, now: at(17) });
    await run(at(18));
    expect(graph.published.filter((p) => p.node.endsWith("media_publish"))).toHaveLength(1);
    expect(stateOf(id).state).toBe("published");
  });

  it("an unanswered Facebook post is found on the page by its words", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    graph.failOn.set(`${PAGE.andar}/photos`, new Error("socket hang up"));
    await run(at(0));
    expect(jobs(id).find((j) => j.key === "andar-facebook")).toMatchObject({ status: "sending", stage: "publishing" });
    const real = graph.get.bind(graph);
    graph.get = async (node: string, params: Params, token?: string) =>
      node === `${PAGE.andar}/published_posts`
        ? { data: [{ id: "1001_99", message: "Come see the workshop. #andar", permalink_url: "https://www.facebook.com/1001_99" }] }
        : real(node, params, token ?? "");
    await run(at(1));
    expect(jobs(id).find((j) => j.key === "andar-facebook")).toMatchObject({ status: "published", remote_post_id: "1001_99" });
  });

  it("a clear no from Meta fails the job with plain words; nothing half-goes out", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    graph.failOn.set(`${IG.andar}/media`, new GraphError(explainGraphError({ code: 190 }), 400, 190, null, false));
    await run(at(-10));
    expect(stateOf(id).state).toBe("failed");
    expect(stateOf(id).state_reason).toMatch(/reconnect it on Pinch's Channels screen/);
    await run(at(0));
    expect(graph.published).toHaveLength(0); // Facebook waited instead of half-posting
  });
});

describe("safety checks before anything is sent", () => {
  it("refuses a channel connected to a page with another name", async () => {
    graph.names[IG.andar] = { id: IG.andar, username: "nestworkspaces", name: "Nest Workspaces" };
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await run(at(-10));
    expect(s.failed[0]).toMatch(/connected to @nestworkspaces, not "made.to.andar"/);
    expect(graph.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("refuses a channel that isn't connected", async () => {
    db.prepare("DELETE FROM channel_credentials WHERE channel_id = ?").run(chanId("andar-instagram"));
    const { id } = newPost();
    approve(id);
    confirm(id);
    expect((await run(at(-10))).failed[0]).toMatch(/isn't connected to Pinch yet/);
  });

  it("refuses an Instagram feed image outside 4:5 to 1.91:1, before the morning of", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/wide.png" }] });
    approve(id);
    confirm(id);
    const s = await run(at(-120)); // well before the slot: local checks still run
    expect(s.failed[0]).toMatch(/300×100; Instagram feed images must be between 4:5/);
  });

  it("refuses too many hashtags for Instagram", async () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ");
    const { id } = newPost({ caption: `Hello ${tags}` });
    approve(id);
    confirm(id);
    expect((await run(at(-10))).failed[0]).toMatch(/at most 30 hashtags/);
  });

  it("a page can only be connected to one channel", () => {
    expect(() => connect("nest-facebook", PAGE.andar, "Andar", PAGE.andar)).toThrow(/already connected to another channel/);
  });

  it("tokens are stored encrypted and unreadable with another secret", () => {
    const row = db.prepare("SELECT token_enc FROM channel_credentials LIMIT 1").get() as { token_enc: string };
    expect(row.token_enc).not.toContain("tok-");
    expect(getCredential(db, chanId("andar-facebook"))?.token).toBe("tok-andar-facebook");
    expect(unseal(row.token_enc, { PINCH_SECRET: "another-secret-0123456789" } as any)).toBeNull();
    expect(unseal(seal("x"))).toBe("x");
  });
});

describe("mixing engines", () => {
  it("Facebook on Pinch's engine, Instagram still on Postiz", async () => {
    brands = onMeta(loadBrandConfig(), ["andar-facebook"]);
    syncBrands(db, brands);
    const created: any[] = [];
    const postiz = {
      integrations: async () => [{ id: "cmvrruy9s0016ny8jbg4d5xyc", name: "Andar", identifier: "instagram", profile: "made.to.andar" }],
      upload: async (f: string) => ({ id: f, path: f }),
      createPost: async (i: any) => (created.push(i), `pz${created.length}`),
      listPosts: async () => created.map((c, n) => ({ id: `pz${n + 1}`, state: "QUEUE" })),
      deletePost: async () => {},
    };
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await runPublisher(db, { meta, postiz }, { brands, now: at(-100) });
    expect(created).toHaveLength(1); // Postiz gets it straight away, for the slot
    expect(graph.published).toHaveLength(0);
    await runPublisher(db, { meta, postiz }, { brands, now: at(0) });
    expect(graph.published.map((p) => p.node)).toEqual([`${PAGE.andar}/photos`]);
    expect(created).toHaveLength(1);
  });

  it("a channel set to an engine this machine doesn't have is refused, never rerouted", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    const s = await runPublisher(db, {}, { brands, now: at(-10) });
    expect(s.failed[0]).toMatch(/Pinch's own engine, which isn't set up/);
  });
});

describe("health", () => {
  it("flags a channel on Pinch's engine that can't post, with posts coming", () => {
    newPost();
    db.prepare("UPDATE channel_credentials SET problem = 'The login for this page expired' WHERE channel_id = ?").run(chanId("andar-instagram"));
    const issues = publishHealth(db, brands, NOW);
    expect(issues.find((i) => i.code === "channel-broken")?.text).toBe("Andar can't post to Instagram: The login for this page expired");
    expect(channelIssues(db, NOW).map((c) => [c.platform, c.reason, c.detail])).toEqual([["instagram", "problem", "The login for this page expired"]]);
  });

  it("a confirmed post on Pinch's engine isn't 'stuck' before its slot", () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    expect(publishHealth(db, brands, at(-30)).some((i) => i.code === "post-stuck")).toBe(false);
    expect(publishHealth(db, brands, at(15)).find((i) => i.code === "post-stuck")?.text).toMatch(/hasn't gone out yet/);
  });
});

describe("connecting pages", () => {
  const page = (id: string, name: string, ig?: { id: string; username: string }): MetaPage => ({
    id,
    name,
    access_token: `pt-${id}`,
    tasks: ["CREATE_CONTENT", "MANAGE"],
    instagram_business_account: ig,
  });

  it("matches pages to channels by name, and Instagram by username", () => {
    const r = matchChannels(loadBrandConfig(), [
      page(PAGE.andar, "Andar", { id: IG.andar, username: "made.to.andar" }),
      page(PAGE.nest, "Nest Workspaces", { id: IG.nest, username: "nestworkspaces" }),
    ]);
    expect(r.matches.map((m) => [m.channelKey, m.accountId, m.pageId])).toEqual([
      ["andar-facebook", PAGE.andar, PAGE.andar],
      ["andar-instagram", IG.andar, PAGE.andar],
      ["nest-facebook", PAGE.nest, PAGE.nest],
    ]);
    // Nest's Instagram is named "Nest Workspaces" in config; its username differs and its name isn't returned here.
    expect(r.notes.join("\n")).toMatch(/nest-instagram: no Instagram business account "Nest Workspaces"/);
  });

  it("refuses an Instagram account linked to another brand's page", () => {
    const r = matchChannels(loadBrandConfig(), [
      page(PAGE.andar, "Andar"),
      page(PAGE.nest, "Nest Workspaces", { id: IG.andar, username: "made.to.andar" }),
    ]);
    expect(r.matches.map((m) => m.channelKey)).not.toContain("andar-instagram");
    expect(r.notes.join("\n")).toMatch(/refusing to mix brands/);
  });

  it("refuses two pages with the same name, and a role that can't post", () => {
    const r = matchChannels(loadBrandConfig(), [page("1", "Andar"), page("2", "Andar"), { ...page(PAGE.nest, "Nest Workspaces"), tasks: ["ANALYZE"] }]);
    expect(r.matches).toHaveLength(0);
    expect(r.notes.join("\n")).toMatch(/several pages are called "Andar"/);
    expect(r.notes.join("\n")).toMatch(/can't create posts/);
  });

  it("connects from a login and saves only Page tokens", async () => {
    db.prepare("DELETE FROM channel_credentials").run();
    const g = new FakeGraph();
    g.get = async (node: string) =>
      node === "me/accounts" ? { data: [page(PAGE.andar, "Andar", { id: IG.andar, username: "made.to.andar" })] } : {};
    const r = await connectFromUserToken(db, g, loadBrandConfig(), "user-token", "nath");
    expect(r.connected).toEqual(["andar-facebook → Andar", "andar-instagram → @made.to.andar"]);
    expect(getCredential(db, chanId("andar-instagram"))).toMatchObject({ accountId: IG.andar, pageId: PAGE.andar, token: `pt-${PAGE.andar}` });
  });

  it("OAuth state is signed, short-lived, and tied to the browser", () => {
    const s = makeState("abc", 1_000_000);
    expect(checkState(s, "abc", 1_000_000)).toBe(true);
    expect(checkState(s, "xyz", 1_000_000)).toBe(false);
    expect(checkState(s, "abc", 1_000_000 + 11 * 60_000)).toBe(false);
    expect(checkState(s.replace(/.$/, "x"), "abc", 1_000_000)).toBe(false);
  });
});

describe("the outbox", () => {
  it("signs expiring links", () => {
    const name = "a".repeat(64) + ".jpg";
    const u = new URL(signOutboxLink("https://pinch.test", name, 0));
    expect(verifyOutboxLink(name, u.searchParams.get("e"), u.searchParams.get("s"), 0)).toBe(true);
    expect(verifyOutboxLink(name, u.searchParams.get("e"), u.searchParams.get("s"), 7 * 3600_000)).toBe(false);
    expect(verifyOutboxLink("b".repeat(64) + ".jpg", u.searchParams.get("e"), u.searchParams.get("s"), 0)).toBe(false);
    expect(verifyOutboxLink("../../.env", u.searchParams.get("e"), u.searchParams.get("s"), 0)).toBe(false);
  });

  it("converts images to JPEG for Instagram", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinch-outbox-"));
    const u = new URL(await new OutboxFiles("https://pinch.test", dir).link(path.join(root, "Posts/Test/feed/wide.png"), { jpeg: true }));
    const name = u.pathname.split("/").pop()!;
    expect(name).toMatch(/^[a-f0-9]{64}\.jpg$/);
    expect((await sharp(path.join(dir, name)).metadata()).format).toBe("jpeg");
  });
});

describe("hiccups", () => {
  it("a rate limit at the slot is tried again next run, still once", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    graph.failOn.set(`${IG.andar}/media_publish`, new GraphError(explainGraphError({ code: 4 }), 400, 4, null, true));
    await run(at(0));
    expect(jobs(id).find((j) => j.key === "andar-instagram")).toMatchObject({ status: "sending", stage: "prepared" });
    await run(at(1));
    expect(graph.published.filter((p) => p.node.endsWith("media_publish"))).toHaveLength(1);
    expect(stateOf(id).state).toBe("published");
  });

  it("Meta not answering a check doesn't fail the post", async () => {
    const { id } = newPost();
    approve(id);
    confirm(id);
    graph.failOn.set(PAGE.andar, new Error("fetch failed"));
    const s = await run(at(-10));
    expect(s.failed[0]).toMatch(/couldn't reach Meta/);
    expect(stateOf(id).state).toBe("approved");
    await run(at(-9));
    await run(at(0));
    expect(stateOf(id).state).toBe("published");
  });
});

describe("review fixes: never twice", () => {
  it("a 'try again' answer (code 2) from the publish call is resolved, never published blind again", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    graph.failOn.set(`${IG.andar}/media_publish`, new GraphError(explainGraphError({ code: 2 }), 500, 2, null, true));
    await run(at(0));
    expect(jobs(id).find((j) => j.key === "andar-instagram")).toMatchObject({ status: "sending", stage: "publishing" });
    await run(at(1));
    await run(at(2));
    expect(graph.calls.filter((c) => c.method === "POST" && c.node.endsWith("media_publish"))).toHaveLength(1);
  });

  it("two publisher runs at once publish a post once", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    await Promise.all([run(at(0)), run(at(0))]);
    expect(graph.published.filter((p) => p.node.endsWith("media_publish"))).toHaveLength(1);
    expect(graph.published.filter((p) => p.node.endsWith("/photos"))).toHaveLength(1);
  });
});

describe("review fixes: on its own day", () => {
  it("a prepared job whose day has passed is dropped, not posted late", async () => {
    const { id } = newPost({ media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] });
    approve(id);
    confirm(id);
    await run(at(-10));
    await run(at(60 * 24));
    expect(graph.published).toHaveLength(0);
    expect(jobs(id).every((j) => j.status === "cancelled")).toBe(true);
  });
});

describe("data deletion", () => {
  const SECRET = "app-secret-123";
  const page = (id: string, name: string, ig?: { id: string; username: string }): MetaPage => ({
    id,
    name,
    access_token: `pt-${id}`,
    tasks: ["CREATE_CONTENT", "MANAGE"],
    instagram_business_account: ig,
  });
  const sign = (payload: object, secret = SECRET) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
    return `${sig}.${body}`;
  };

  it("reads Meta's signed_request only with the right secret and algorithm", async () => {
    const { parseSignedRequest } = await import("@/lib/meta/deletion");
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "42" }), SECRET)?.user_id).toBe("42");
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256", user_id: "42" }, "wrong"), SECRET)).toBeNull();
    expect(parseSignedRequest(sign({ algorithm: "none", user_id: "42" }), SECRET)).toBeNull();
    expect(parseSignedRequest("garbage", SECRET)).toBeNull();
    expect(parseSignedRequest(null, SECRET)).toBeNull();
  });

  it("remembers who connected, and a deletion request removes exactly their logins", async () => {
    const { forgetMetaUser, deletionStatus } = await import("@/lib/meta/deletion");
    db.prepare("DELETE FROM channel_credentials").run();
    const g = new FakeGraph();
    g.get = async (node: string) =>
      node === "me/accounts"
        ? { data: [page(PAGE.andar, "Andar", { id: IG.andar, username: "made.to.andar" })] }
        : node === "me"
          ? { id: "fb-user-7" }
          : {};
    await connectFromUserToken(db, g, loadBrandConfig(), "user-token", "nath");
    const other = db.prepare("SELECT COUNT(*) AS n FROM channel_credentials WHERE meta_user_id = 'fb-user-7'").get() as { n: number };
    expect(other.n).toBe(2);

    expect(forgetMetaUser(db, "someone-else", "data-deletion").removed).toBe(0);
    const r = forgetMetaUser(db, "fb-user-7", "data-deletion");
    expect(r.removed).toBe(2);
    expect(getCredential(db, chanId("andar-facebook"))).toBeNull();
    expect(deletionStatus(db, r.code)).toMatchObject({ kind: "data-deletion", removed: 2 });
    expect(deletionStatus(db, "nope")).toBeNull();
  });

  it("disconnecting by hand deletes the login, but not while a post is on its way out", async () => {
    const { disconnectChannel } = await import("@/lib/meta/deletion");
    const id = chanId("andar-facebook");
    expect(getCredential(db, id)).not.toBeNull();
    const post = newPost();
    db.prepare(
      "INSERT INTO publish_jobs (post_id, channel_id, part, status, source, provider) VALUES (?, ?, 'feed', 'sending', 'pinch', 'meta')",
    ).run(post.id, id);
    expect(disconnectChannel(db, "andar-facebook", "nath").error).toMatch(/on its way out/);
    expect(getCredential(db, id)).not.toBeNull();
    db.prepare("UPDATE publish_jobs SET status = 'published' WHERE channel_id = ?").run(id);
    expect(disconnectChannel(db, "andar-facebook", "nath")).toEqual({ removed: true });
    expect(getCredential(db, id)).toBeNull();
    expect(disconnectChannel(db, "andar-facebook", "nath")).toEqual({ removed: false });
    expect(disconnectChannel(db, "no-such", "nath").error).toBe("No such channel");
  });
});
