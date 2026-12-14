import fs from "node:fs";
import path from "node:path";
import type { DB } from "./db";
import type { BrandConfig } from "./brands";
import { brandBySlug, brandRoot, fileInBrand } from "./brands";
import type { Part, PostState } from "./import/queue";
import { UNFINISHED_MARKERS } from "./import/captions";
import { DecisionError, hasYes } from "./review";
import { todayIn } from "./time";
import { PostizRefused, type PostizApi, type PostizIntegration, type PostizMedia } from "./postiz";

/**
 * Day-of confirm and publishing (phase 3).
 *
 * The rule: nothing reaches Postiz unless Nath approved this exact version
 * (a yes in Pinch, never the importer) AND confirmed it on the day it goes out.
 * Both are checked again, from the database, right before every call that
 * creates a post in Postiz. Only brands switched over to Pinch
 * (`"publishing": "pinch"` in config/brands.json) are ever sent.
 */

/** How far ahead of "now" a post must be scheduled, so Postiz has time to pick it up. */
export const MIN_LEAD_MS = 2 * 60_000;
/** Threads refuses longer captions. */
const THREADS_MAX = 500;

export function publishesViaPinch(brand: Pick<BrandConfig, "publishing"> | undefined): boolean {
  return brand?.publishing === "pinch";
}

interface PostRow {
  id: number;
  brand_id: number;
  brand_slug: string;
  timezone: string;
  external_id: string;
  title: string;
  local_date: string;
  local_time: string;
  scheduled_at: string;
  state: PostState;
  current_version_id: number | null;
}

function loadPost(db: DB, postId: number): PostRow | undefined {
  return db
    .prepare(
      `SELECT p.id, p.brand_id, b.slug AS brand_slug, b.timezone, p.external_id, p.title, p.local_date, p.local_time,
              p.scheduled_at, p.state, p.current_version_id
       FROM posts p JOIN brands b ON b.id = p.brand_id WHERE p.id = ?`,
    )
    .get(postId) as PostRow | undefined;
}

/**
 * True when a person confirmed this exact version on the day it goes out, and
 * hasn't since held, dropped or sent it back.
 */
export function hasConfirm(db: DB, postId: number): boolean {
  const post = loadPost(db, postId);
  if (!post || post.current_version_id == null) return false;
  const confirms = db
    .prepare(
      `SELECT id, created_at FROM decisions WHERE post_id = ? AND version_id = ? AND action = 'confirm'
       AND actor <> 'import' AND undone_at IS NULL ORDER BY id DESC`,
    )
    .all(postId, post.current_version_id) as { id: number; created_at: string }[];
  const onTheDay = confirms.find((c) => todayIn(post.timezone, new Date(c.created_at)) === post.local_date);
  if (!onTheDay) return false;
  const stop = db
    .prepare(
      `SELECT MAX(id) AS id FROM decisions WHERE post_id = ? AND action IN ('hold','reject','revise') AND undone_at IS NULL`,
    )
    .get(postId) as { id: number | null };
  return stop.id == null || onTheDay.id > stop.id;
}

/** Both yeses, on the current version, for a brand that publishes through Pinch. The one gate before Postiz. */
export function cleared(db: DB, postId: number, brands: BrandConfig[]): boolean {
  const post = loadPost(db, postId);
  if (!post) return false;
  if (!publishesViaPinch(brandBySlug(brands, post.brand_slug))) return false;
  // 'failed' too, so a half-sent post keeps the channels that did reach Postiz.
  if (post.state !== "approved" && post.state !== "scheduled" && post.state !== "failed") return false;
  return hasYes(db, postId, post.current_version_id) && hasConfirm(db, postId);
}

/** A new send only goes out on the post's own day: a confirm from an earlier day never sends a late post. */
function onItsDay(post: Pick<PostRow, "timezone" | "local_date">, now: Date): boolean {
  return todayIn(post.timezone, now) === post.local_date;
}

function record(
  db: DB,
  post: PostRow,
  action: "confirm" | "hold" | "approve",
  to: PostState,
  reason: string,
  o: { actor: string; now: string; comment?: string | null; via?: string | null; prevState?: string; prevReason?: string | null },
): number {
  db.prepare("UPDATE posts SET state = ?, state_reason = ?, updated_at = ? WHERE id = ?").run(to, reason, o.now, post.id);
  const { id } = db
    .prepare(
      `INSERT INTO decisions (post_id, version_id, action, comment, actor, created_at, prev_state, prev_reason, via)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .get(post.id, post.current_version_id, action, o.comment ?? null, o.actor, o.now, o.prevState ?? post.state, o.prevReason ?? null, o.via ?? null) as {
    id: number;
  };
  return id;
}

/**
 * Nath's day-of confirm: "yes, this goes out today". Only for the version Nath
 * approved, only on the post's own day, only for brands switched over to Pinch.
 * The publisher sends it to Postiz within a minute.
 */
export function confirmPost(
  db: DB,
  postId: number,
  opts: { actor: string; versionId: number | null; brands: BrandConfig[]; via?: string | null; now?: Date },
): { postId: number; state: PostState; decisionId: number } {
  const nowD = opts.now ?? new Date();
  const now = nowD.toISOString();
  return db.transaction(() => {
    const post = loadPost(db, postId);
    if (!post) throw new DecisionError("No such post", 404);
    if (!publishesViaPinch(brandBySlug(opts.brands, post.brand_slug)))
      throw new DecisionError("This page still posts through the old pipeline", 409);
    if (post.state !== "approved") throw new DecisionError(`Can't confirm a post that is ${post.state}`, 409);
    if (opts.versionId == null) throw new DecisionError("Say which version you're confirming", 400);
    if (opts.versionId !== post.current_version_id)
      throw new DecisionError("A newer version arrived while you were looking; check it first", 409);
    if (!hasYes(db, postId, post.current_version_id)) throw new DecisionError("Approve this version first", 409);
    if (todayIn(post.timezone, nowD) !== post.local_date)
      throw new DecisionError("You can confirm a post only on the day it goes out", 409);
    if (hasConfirm(db, postId)) throw new DecisionError("Already confirmed", 409);
    const prevReason = (db.prepare("SELECT state_reason FROM posts WHERE id = ?").get(postId) as { state_reason: string | null }).state_reason;
    const id = record(db, post, "confirm", "approved", `Confirmed by ${opts.actor}; going to Postiz`, {
      actor: opts.actor,
      now,
      via: opts.via,
      prevReason,
    });
    return { postId, state: "approved" as PostState, decisionId: id };
  })();
}

/**
 * Stop a confirmed post before it goes out. It moves to On hold, and the
 * publisher takes it back out of Postiz on its next run. Too late once posted.
 */
export function stopPost(db: DB, postId: number, opts: { actor: string; via?: string | null; now?: Date }) {
  const now = (opts.now ?? new Date()).toISOString();
  return db.transaction(() => {
    const post = loadPost(db, postId);
    if (!post) throw new DecisionError("No such post", 404);
    if (!["approved", "scheduled", "failed"].includes(post.state))
      throw new DecisionError(`Can't stop a post that is ${post.state}`, 409);
    const posted = db
      .prepare("SELECT 1 FROM publish_jobs WHERE post_id = ? AND source = 'pinch' AND status = 'published' LIMIT 1")
      .get(postId);
    if (posted) throw new DecisionError("Already posted on at least one channel; remove it there", 409);
    const prevReason = (db.prepare("SELECT state_reason FROM posts WHERE id = ?").get(postId) as { state_reason: string | null }).state_reason;
    const id = record(db, post, "hold", "held", `Stopped by ${opts.actor} before posting`, {
      actor: opts.actor,
      now,
      via: opts.via,
      comment: "Stopped before posting",
      prevReason,
    });
    return { postId, state: "held" as PostState, decisionId: id };
  })();
}

/**
 * After a failed send: clear the failed tries so the publisher sends the
 * missing channels again. Channels already in Postiz are left alone.
 * Still needs both yeses (so on another day, confirm again).
 */
export function retryPost(db: DB, postId: number, opts: { actor: string; brands: BrandConfig[]; now?: Date }) {
  const now = (opts.now ?? new Date()).toISOString();
  return db.transaction(() => {
    const post = loadPost(db, postId);
    if (!post) throw new DecisionError("No such post", 404);
    if (post.state !== "failed") throw new DecisionError(`Nothing to try again: the post is ${post.state}`, 409);
    db.prepare(
      `UPDATE publish_jobs SET status = 'cancelled', updated_at = ?
       WHERE post_id = ? AND source = 'pinch' AND status IN ('failed','sending')`,
    ).run(now, postId);
    db.prepare("UPDATE posts SET state = 'approved', state_reason = ?, updated_at = ? WHERE id = ?").run(
      `${opts.actor} asked to try again`,
      now,
      postId,
    );
    return { postId, state: "approved" as PostState, cleared: cleared(db, postId, opts.brands) };
  })();
}

// ---------------------------------------------------------------------------
// The publisher: run every minute on the Mac mini (`npm run publish`).

export interface PublishSummary {
  synced: number;
  pulled: string[];
  sent: string[];
  failed: string[];
  wouldSend: string[];
}

interface Target {
  channelId: number;
  key: string;
  platform: string;
  name: string;
  integrationId: string | null;
  part: Part;
}

const platformOf = (identifier: string) => identifier.toLowerCase().split("-")[0];
const norm = (s: string | undefined | null) => (s ?? "").trim().toLowerCase().replace(/^@/, "");

/**
 * Check a channel against what Postiz says that integration is. Returns a
 * reason to refuse, or null. A channel id configured for another brand, or a
 * Postiz account whose name doesn't match the page, is refused: never mix brands.
 */
export function integrationProblem(
  target: Pick<Target, "key" | "platform" | "name" | "integrationId">,
  brandSlug: string,
  brands: BrandConfig[],
  live: Map<string, PostizIntegration>,
): string | null {
  if (!target.integrationId) return `${target.key} has no Postiz channel id in config`;
  const elsewhere = brands.find(
    (b) => b.slug !== brandSlug && b.channels.some((c) => c.postizIntegrationId === target.integrationId),
  );
  if (elsewhere) return `${target.key}'s Postiz channel is also set up for ${elsewhere.name}; refusing to mix pages`;
  const it = live.get(target.integrationId);
  if (!it) return `Postiz has no channel ${target.integrationId} (${target.key}); reconnect it or fix config/brands.json`;
  if (it.disabled) return `${target.key} is turned off in Postiz`;
  if (platformOf(it.identifier) !== target.platform) return `${target.key} is a ${it.identifier} channel in Postiz, not ${target.platform}`;
  if (norm(it.name) !== norm(target.name) && norm(it.profile) !== norm(target.name))
    return `${target.key} is "${it.name}" in Postiz, not "${target.name}"; check it's the right page`;
  return null;
}

function targetsOf(db: DB, post: PostRow): Target[] {
  // The join on brand_id is a second guard on top of the post_channels trigger.
  return db
    .prepare(
      `SELECT c.id AS channelId, c.key, c.platform, c.name, c.postiz_integration_id AS integrationId, pc.part
       FROM post_channels pc JOIN channels c ON c.id = pc.channel_id
       WHERE pc.post_id = ? AND c.brand_id = ? AND c.active = 1
       ORDER BY CASE pc.part WHEN 'feed' THEN 0 WHEN 'reel' THEN 1 ELSE 2 END, c.platform`,
    )
    .all(post.id, post.brand_id) as Target[];
}

function setPostState(db: DB, postId: number, state: PostState, reason: string, now: string) {
  db.prepare("UPDATE posts SET state = ?, state_reason = ?, updated_at = ? WHERE id = ?").run(state, reason, now, postId);
}

/** Bring Pinch's jobs up to date with what Postiz says happened. */
async function syncStatuses(db: DB, api: PostizApi, now: string): Promise<number> {
  const jobs = db
    .prepare(
      `SELECT j.id, j.post_id, j.postiz_post_id, j.publish_at, c.platform FROM publish_jobs j
       LEFT JOIN channels c ON c.id = j.channel_id
       WHERE j.source = 'pinch' AND j.status = 'scheduled' AND j.postiz_post_id IS NOT NULL`,
    )
    .all() as { id: number; post_id: number; postiz_post_id: string; publish_at: string; platform: string | null }[];
  if (!jobs.length) return 0;
  const times = jobs.map((j) => Date.parse(j.publish_at));
  const start = new Date(Math.min(...times) - 2 * 86400_000).toISOString();
  const end = new Date(Math.max(...times) + 2 * 86400_000).toISOString();
  const live = new Map((await api.listPosts(start, end)).map((p) => [p.id, p]));

  let changed = 0;
  const touched = new Set<number>();
  for (const j of jobs) {
    const p = live.get(j.postiz_post_id);
    let status: string | null = null;
    let error: string | null = null;
    if (!p) {
      // An empty answer is more likely an API hiccup than every post deleted; only call it gone when Postiz listed others.
      if (!live.size) continue;
      status = "failed";
      error = "No longer in Postiz (deleted there?)";
    } else if (p.state === "PUBLISHED") status = "published";
    else if (p.state === "ERROR") {
      status = "failed";
      error = p.error || `Postiz couldn't post it to ${j.platform ?? "the channel"}; open Postiz to see why`;
    }
    if (!status) continue;
    db.prepare("UPDATE publish_jobs SET status = ?, error = ?, release_url = ?, updated_at = ? WHERE id = ?").run(
      status,
      error,
      p?.releaseURL ?? null,
      now,
      j.id,
    );
    touched.add(j.post_id);
    changed++;
  }
  for (const postId of touched) rollUp(db, postId, now);
  return changed;
}

/** A post's state from its current version's jobs: all posted → Posted; any failed → Failed; all in Postiz → Scheduled. */
function rollUp(db: DB, postId: number, now: string) {
  const post = loadPost(db, postId);
  if (!post) return;
  // A Stop (held), send-back or drop wins over Scheduled/Failed until pullBack has run, but a post that
  // went live anyway always shows Posted: that also blocks any new decision on it.
  const onItsWay = ["approved", "scheduled", "failed", "published"].includes(post.state);
  const jobs = db
    .prepare(
      `SELECT j.status, j.error, c.platform, j.part FROM publish_jobs j LEFT JOIN channels c ON c.id = j.channel_id
       WHERE j.post_id = ? AND j.version_id = ? AND j.source = 'pinch' AND j.status <> 'cancelled'`,
    )
    .all(postId, post.current_version_id) as { status: string; error: string | null; platform: string; part: string }[];
  const expected = targetsOf(db, post).length;
  if (!jobs.length) return;
  if (!onItsWay) {
    if (jobs.some((j) => j.status === "published")) setPostState(db, postId, "published", "Posted (it went out before the stop reached Postiz)", now);
    return;
  }
  const failed = jobs.find((j) => j.status === "failed" || j.status === "sending");
  if (failed) {
    const what = `${failed.part} on ${failed.platform}`;
    setPostState(db, postId, "failed", failed.status === "sending" ? `Sending ${what} was interrupted; check Postiz, then try again` : `${what}: ${failed.error}`, now);
  } else if (jobs.length >= expected && jobs.every((j) => j.status === "published")) {
    setPostState(db, postId, "published", "Posted", now);
  } else if (jobs.length >= expected && jobs.every((j) => j.status === "scheduled" || j.status === "published")) {
    setPostState(db, postId, "scheduled", `In Postiz for ${post.local_time}`, now);
  }
}

/**
 * Take back out of Postiz anything that lost its clearance: undone confirm,
 * stopped, sent back, changed (a new version), or a brand switched back.
 */
async function pullBack(db: DB, api: PostizApi, brands: BrandConfig[], now: string, dryRun: boolean): Promise<string[]> {
  const jobs = db
    .prepare(
      `SELECT j.id, j.post_id, j.version_id, j.postiz_post_id, j.status, p.current_version_id, p.external_id, j.part, c.platform
       FROM publish_jobs j JOIN posts p ON p.id = j.post_id LEFT JOIN channels c ON c.id = j.channel_id
       WHERE j.source = 'pinch' AND j.status = 'scheduled' AND j.postiz_post_id IS NOT NULL`,
    )
    .all() as any[];
  const pulled: string[] = [];
  const touched = new Set<number>();
  for (const j of jobs) {
    if (j.version_id === j.current_version_id && cleared(db, j.post_id, brands)) continue;
    const label = `${j.external_id} ${j.part} on ${j.platform}`;
    if (dryRun) {
      pulled.push(`WOULD PULL ${label}`);
      continue;
    }
    try {
      await api.deletePost(j.postiz_post_id);
    } catch (e) {
      if (!(e instanceof PostizRefused && e.status === 404)) {
        pulled.push(`COULDN'T PULL ${label}: ${(e as Error).message}`);
        continue;
      }
    }
    db.prepare("UPDATE publish_jobs SET status = 'cancelled', error = ?, updated_at = ? WHERE id = ?").run(
      "Taken back out of Postiz: no longer confirmed for this version",
      now,
      j.id,
    );
    touched.add(j.post_id);
    pulled.push(`PULLED ${label}`);
  }
  for (const postId of touched) {
    const p = loadPost(db, postId);
    if (p?.state === "scheduled") setPostState(db, postId, "approved", "Taken back out of Postiz", now);
  }
  return pulled;
}

/** Send one cleared post: one Postiz post per channel and part, claimed first so it can never go twice. */
async function sendPost(
  db: DB,
  api: PostizApi,
  post: PostRow,
  brand: BrandConfig,
  brands: BrandConfig[],
  live: Map<string, PostizIntegration>,
  o: { now: Date; dryRun: boolean; summary: PublishSummary },
) {
  const nowIso = o.now.toISOString();
  const versionId = post.current_version_id!;
  const fail = (reason: string) => {
    if (!o.dryRun) setPostState(db, post.id, "failed", reason, nowIso);
    o.summary.failed.push(`${post.external_id}: ${reason}`);
  };

  const root = brandRoot(brand);
  if (!root) return fail(`${brand.name}'s folder isn't set on this machine (${brand.rootEnv})`);
  const version = db.prepare("SELECT caption FROM versions WHERE id = ? AND post_id = ?").get(versionId, post.id) as
    | { caption: string | null }
    | undefined;
  if (!version) return fail("The approved version is missing");
  const caption = (version.caption ?? "").trim();
  const media = db
    .prepare("SELECT id, part, position, path FROM media WHERE version_id = ? ORDER BY position")
    .all(versionId) as { id: number; part: Part; position: number; path: string }[];

  const targets = targetsOf(db, post);
  if (!targets.length) return fail("No active channels for this post");
  const already = new Map(
    (
      db
        .prepare(
          `SELECT channel_id, part, status FROM publish_jobs WHERE post_id = ? AND version_id = ? AND source = 'pinch' AND status <> 'cancelled'`,
        )
        .all(post.id, versionId) as { channel_id: number; part: Part; status: string }[]
    ).map((j) => [`${j.channel_id}:${j.part}`, j.status]),
  );
  const todo = targets.filter((t) => !already.has(`${t.channelId}:${t.part}`));
  const stuck = targets.find((t) => already.get(`${t.channelId}:${t.part}`) === "sending");
  if (stuck) return fail(`Sending ${stuck.part} on ${stuck.platform} was interrupted; check Postiz, then try again`);
  if (!todo.length) {
    if (!o.dryRun) rollUp(db, post.id, nowIso);
    return;
  }

  // Check everything before sending anything, so a post doesn't half-go out over a fixable problem.
  for (const t of todo) {
    const problem = integrationProblem(t, brand.slug, brands, live);
    if (problem) return fail(problem);
    const files = media.filter((m) => m.part === t.part);
    if (!files.length) return fail(`No ${t.part} files in the approved version`);
    for (const m of files) if (!fileInBrand(root, m.path)) return fail(`Missing file: ${m.path}`);
    if (t.part !== "story") {
      if (!caption) return fail("The caption is empty");
      const marker = UNFINISHED_MARKERS.find((mk) => caption.includes(mk));
      if (marker) return fail(`The caption still has "${marker}" in it`);
      if (t.platform === "threads" && caption.length > THREADS_MAX) return fail(`Too long for Threads (${caption.length} > ${THREADS_MAX})`);
    }
  }

  const at = new Date(Math.max(Date.parse(post.scheduled_at), o.now.getTime() + MIN_LEAD_MS)).toISOString();
  if (o.dryRun) {
    for (const t of todo) o.summary.wouldSend.push(`${post.external_id} ${t.part} → ${t.key} at ${at}`);
    return;
  }

  const startedAt = Date.now();
  const uploaded = new Map<number, PostizMedia>();
  const claim = db.prepare(
    `INSERT INTO publish_jobs (post_id, version_id, channel_id, part, status, publish_at, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'sending', ?, 'pinch', ?, ?) RETURNING id`,
  );
  for (const t of todo) {
    // The gate, again, right before Postiz: the state may have changed while we uploaded.
    if (!cleared(db, post.id, brands) || loadPost(db, post.id)?.current_version_id !== versionId || !onItsDay(post, o.now)) {
      o.summary.failed.push(`${post.external_id}: no longer confirmed; stopped before sending`);
      break;
    }
    let jobId: number;
    try {
      jobId = (claim.get(post.id, versionId, t.channelId, t.part, at, nowIso, nowIso) as { id: number }).id;
    } catch {
      continue; // someone else claimed it
    }
    try {
      const files: PostizMedia[] = [];
      for (const m of media.filter((x) => x.part === t.part)) {
        if (!uploaded.has(m.id)) uploaded.set(m.id, await api.upload(fileInBrand(root, m.path)!));
        files.push(uploaded.get(m.id)!);
      }
      // Uploads can take minutes: check the gate once more, so a Stop pressed meanwhile still wins.
      const sendNow = new Date(o.now.getTime() + (Date.now() - startedAt));
      if (!cleared(db, post.id, brands) || loadPost(db, post.id)?.current_version_id !== versionId || !onItsDay(post, sendNow)) {
        db.prepare("UPDATE publish_jobs SET status = 'cancelled', error = ?, updated_at = ? WHERE id = ?").run(
          "Stopped before sending: no longer confirmed",
          sendNow.toISOString(),
          jobId,
        );
        o.summary.failed.push(`${post.external_id}: no longer confirmed; stopped before sending`);
        break;
      }
      // If slow uploads left less than a minute before `at`, push it out again so Postiz isn't handed a past
      // time, but never past the post's own day.
      const sendAt = Date.parse(at) >= sendNow.getTime() + MIN_LEAD_MS / 2 ? at : new Date(sendNow.getTime() + MIN_LEAD_MS).toISOString();
      if (todayIn(post.timezone, new Date(sendAt)) !== post.local_date) {
        db.prepare("UPDATE publish_jobs SET status = 'cancelled', error = ?, updated_at = ? WHERE id = ?").run(
          "Its day ended before it could be sent",
          sendNow.toISOString(),
          jobId,
        );
        o.summary.failed.push(`${post.external_id}: its day ended before it could be sent`);
        break;
      }
      const postizId = await api.createPost({
        type: "schedule",
        date: sendAt,
        integrationId: t.integrationId!,
        content: t.part === "story" ? " " : caption, // Postiz rejects an empty post; stories go uncaptioned
        media: files,
        settings: t.platform === "instagram" ? { post_type: t.part === "story" ? "story" : "post" } : undefined,
      });
      db.prepare("UPDATE publish_jobs SET postiz_post_id = ?, status = 'scheduled', updated_at = ? WHERE id = ?").run(
        postizId,
        new Date().toISOString(),
        jobId,
      );
      o.summary.sent.push(`${post.external_id} ${t.part} → ${t.key} at ${at}`);
    } catch (e) {
      const msg = (e as Error).message;
      // A clear "no" from Postiz means nothing was created. Anything else (timeout, 5xx) might have been,
      // so the claim stays as 'sending' and Nath checks Postiz before trying again.
      const definite = e instanceof PostizRefused && e.status < 500;
      db.prepare("UPDATE publish_jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?").run(
        definite ? "failed" : "sending",
        msg.slice(0, 500),
        new Date().toISOString(),
        jobId,
      );
      o.summary.failed.push(`${post.external_id} ${t.part} → ${t.key}: ${msg}`);
    }
  }
  rollUp(db, post.id, new Date().toISOString());
}

/**
 * One publisher run: sync what Postiz did, take back anything no longer
 * cleared, then send every post that has both yeses.
 */
export async function runPublisher(
  db: DB,
  api: PostizApi,
  opts: { brands: BrandConfig[]; now?: Date; dryRun?: boolean },
): Promise<PublishSummary> {
  const now = opts.now ?? new Date();
  const nowIso = now.toISOString();
  const dryRun = !!opts.dryRun;
  const summary: PublishSummary = { synced: 0, pulled: [], sent: [], failed: [], wouldSend: [] };

  if (!dryRun) {
    // A Postiz hiccup here must not stop pullBack below: a Stop has to reach Postiz even then.
    try {
      summary.synced = await syncStatuses(db, api, nowIso);
    } catch (e) {
      summary.failed.push(`Couldn't read back from Postiz: ${(e as Error).message}`);
    }
  }
  summary.pulled = await pullBack(db, api, opts.brands, nowIso, dryRun);

  const pinchBrands = opts.brands.filter(publishesViaPinch);
  if (!pinchBrands.length) return summary;
  const candidates = db
    .prepare(
      `SELECT p.id FROM posts p JOIN brands b ON b.id = p.brand_id
       WHERE p.state = 'approved' AND b.slug IN (${pinchBrands.map(() => "?").join(",")})
       ORDER BY p.scheduled_at`,
    )
    .all(...pinchBrands.map((b) => b.slug)) as { id: number }[];
  const ready: number[] = [];
  for (const { id } of candidates) {
    if (!cleared(db, id, opts.brands)) continue;
    const post = loadPost(db, id)!;
    if (onItsDay(post, now)) ready.push(id);
    else if (!dryRun && post.local_date < todayIn(post.timezone, now)) {
      const partly = db
        .prepare("SELECT 1 FROM publish_jobs WHERE post_id = ? AND version_id = ? AND source = 'pinch' AND status <> 'cancelled' LIMIT 1")
        .get(id, post.current_version_id);
      setPostState(
        db,
        id,
        "failed",
        partly
          ? "Its day passed with only some channels sent; the rest didn't go out. Check Postiz"
          : "Its day passed before it could go out; pick a new date and confirm again",
        nowIso,
      );
      summary.failed.push(`${post.external_id}: its day passed before it went out`);
    }
  }
  if (!ready.length) return summary;

  const live = new Map((await api.integrations()).map((i) => [i.id, i]));
  for (const id of ready) {
    const post = loadPost(db, id)!;
    const brand = brandBySlug(opts.brands, post.brand_slug)!;
    await sendPost(db, api, post, brand, opts.brands, live, { now, dryRun, summary });
  }
  return summary;
}

/** Today's posts for brands on Pinch that have a yes and still need the day-of confirm. */
export function awaitingConfirm(db: DB, brands: BrandConfig[], now = new Date()) {
  const out: { id: number; brandSlug: string; localDate: string; localTime: string }[] = [];
  for (const b of brands.filter(publishesViaPinch)) {
    const today = todayIn(b.timezone, now);
    const rows = db
      .prepare(
        `SELECT p.id, p.local_date AS localDate, p.local_time AS localTime FROM posts p JOIN brands b ON b.id = p.brand_id
         WHERE b.slug = ? AND p.state = 'approved' AND p.local_date = ? ORDER BY p.local_time`,
      )
      .all(b.slug, today) as { id: number; localDate: string; localTime: string }[];
    for (const r of rows) {
      const p = loadPost(db, r.id)!;
      if (hasYes(db, r.id, p.current_version_id) && !hasConfirm(db, r.id)) out.push({ ...r, brandSlug: b.slug });
    }
  }
  return out;
}
