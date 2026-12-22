import type { DB } from "./db";
import type { BrandConfig } from "./brands";
import { awaitingConfirm, hasConfirm, publishesViaPinch } from "./publish";

/**
 * How publishing is doing, for the red line on the inbox and for alerts.
 * The publisher records a heartbeat on every run (`app_status`).
 */

export function setStatus(db: DB, key: string, value: string, now = new Date()) {
  db.prepare(
    `INSERT INTO app_status (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, value, now.toISOString());
}

export function getStatus(db: DB, key: string): { value: string; updatedAt: string } | null {
  const r = db.prepare("SELECT value, updated_at AS updatedAt FROM app_status WHERE key = ?").get(key) as
    | { value: string; updatedAt: string }
    | undefined;
  return r ?? null;
}

/** Record the outcome of one publisher run. */
export function recordRun(db: DB, outcome: { ok: boolean; error?: string }, now = new Date()) {
  // One commit a minute, not three.
  db.transaction(() => {
    setStatus(db, "publisher.last_run", now.toISOString(), now);
    if (outcome.ok) {
      setStatus(db, "publisher.last_ok", now.toISOString(), now);
      db.prepare("DELETE FROM app_status WHERE key = 'publisher.last_error'").run();
    } else setStatus(db, "publisher.last_error", outcome.error ?? "unknown error", now);
  })();
}

export interface HealthIssue {
  code: "publisher-silent" | "publisher-error" | "backup-stale" | "post-failed" | "post-stuck" | "post-missed" | "channel-broken" | "captions-unreadable";
  text: string;
  postId?: number;
  channelKey?: string;
}

/** The publisher should run every minute; after this long without a run, say so. */
const SILENT_MS = 5 * 60_000;
/** A confirmed post should reach Postiz on the next run (or, on Pinch's own engine, go out at its slot); after this long, say so. */
const STUCK_MS = 10 * 60_000;

/** Once nightly backups have run on this machine, say so when the last good one is more than a day and a half old. */
const BACKUP_STALE_MS = 36 * 3600_000;

export function publishHealth(db: DB, brands: BrandConfig[], now = new Date()): HealthIssue[] {
  const issues: HealthIssue[] = [];
  const backup = getStatus(db, "backup.last_ok");
  if (backup && now.getTime() - Date.parse(backup.value) > BACKUP_STALE_MS)
    issues.push({ code: "backup-stale", text: `The nightly backup hasn't worked since ${backup.value.slice(0, 10)}` });
  // The importer's last run per brand: an unreadable caption file means Pinch is showing old captions.
  for (const b of brands) {
    const run = db
      .prepare("SELECT r.warnings FROM import_runs r JOIN brands x ON x.id = r.brand_id WHERE x.slug = ? ORDER BY r.id DESC LIMIT 1")
      .get(b.slug) as { warnings: string } | undefined;
    let ws: string[] = [];
    try {
      ws = run ? (JSON.parse(run.warnings) as string[]) : [];
    } catch {}
    const m = ws.map((w) => /^caption file couldn't be read for (\d+) post/.exec(w)).find(Boolean);
    if (m)
      issues.push({
        code: "captions-unreadable",
        channelKey: b.slug,
        text: `${b.name}: Pinch can't read the caption file for ${m[1]} post${m[1] === "1" ? "" : "s"}, so it shows the captions it had. If it's in Dropbox, make the ${b.name} folder available offline.`,
      });
  }
  const pinch = brands.filter(publishesViaPinch).map((b) => b.slug);
  const liveJobs = (
    db.prepare("SELECT COUNT(*) AS n FROM publish_jobs WHERE source = 'pinch' AND status IN ('scheduled','sending')").get() as { n: number }
  ).n;
  if (!pinch.length && !liveJobs) return issues;

  const lastRun = getStatus(db, "publisher.last_run");
  if (!lastRun || now.getTime() - Date.parse(lastRun.value) > SILENT_MS)
    issues.push({
      code: "publisher-silent",
      text: lastRun ? `The publisher hasn't run since ${lastRun.value.slice(11, 16)} UTC` : "The publisher has never run on this machine",
    });
  const lastError = getStatus(db, "publisher.last_error");
  if (lastError) issues.push({ code: "publisher-error", text: `The publisher hit an error: ${lastError.value.slice(0, 160)}` });

  if (!pinch.length) return issues;
  const inPinch = `b.slug IN (${pinch.map(() => "?").join(",")})`;
  const since = new Date(now.getTime() - 2 * 86400_000).toISOString();
  for (const r of db
    .prepare(
      `SELECT p.id, p.external_id, p.title, p.state_reason FROM posts p JOIN brands b ON b.id = p.brand_id
       WHERE ${inPinch} AND p.state = 'failed' AND p.scheduled_at >= ? ORDER BY p.scheduled_at`,
    )
    .all(...pinch, since) as any[])
    issues.push({ code: "post-failed", postId: r.id, text: `${r.external_id} didn't go out: ${r.state_reason ?? "see the post"}` });

  // Confirmed a while ago but still not out (Postiz: should arrive on the next run; Pinch's own engine: by its slot).
  for (const r of db
    .prepare(
      `SELECT p.id, p.external_id, p.scheduled_at, MAX(d.created_at) AS at,
              SUM(CASE WHEN c.provider = 'postiz' THEN 1 ELSE 0 END) AS viaPostiz
       FROM posts p JOIN brands b ON b.id = p.brand_id
       JOIN decisions d ON d.post_id = p.id AND d.version_id = p.current_version_id AND d.action = 'confirm' AND d.undone_at IS NULL
       JOIN post_channels pc ON pc.post_id = p.id JOIN channels c ON c.id = pc.channel_id AND c.active = 1
       WHERE ${inPinch} AND p.state = 'approved' GROUP BY p.id`,
    )
    .all(...pinch) as any[]) {
    const due = r.viaPostiz ? Date.parse(r.at) : Math.max(Date.parse(r.at), Date.parse(r.scheduled_at));
    if (now.getTime() - due > STUCK_MS && hasConfirm(db, r.id))
      issues.push({
        code: "post-stuck",
        postId: r.id,
        text: r.viaPostiz ? `${r.external_id} was confirmed but hasn't reached Postiz yet` : `${r.external_id} was confirmed but hasn't gone out yet`,
      });
  }
  // Channels on Pinch's own engine that can't post (not connected, login gone, wrong page, quota used up) with posts coming.
  for (const c of db
    .prepare(
      `SELECT c.key, b.name AS brand, c.platform, k.channel_id AS connected, k.problem FROM channels c JOIN brands b ON b.id = c.brand_id
       LEFT JOIN channel_credentials k ON k.channel_id = c.id
       WHERE ${inPinch} AND c.active = 1 AND c.provider = 'meta' AND (k.channel_id IS NULL OR k.problem IS NOT NULL)
         AND EXISTS (SELECT 1 FROM post_channels pc JOIN posts p ON p.id = pc.post_id
                     WHERE pc.channel_id = c.id AND p.scheduled_at >= ? AND p.state IN ('review','approved','scheduled','failed'))`,
    )
    .all(...pinch, now.toISOString()) as any[])
    issues.push({
      code: "channel-broken",
      channelKey: c.key,
      text: `${c.brand} can't post to ${c.platform === "instagram" ? "Instagram" : "Facebook"}: ${c.connected ? c.problem : "not connected to Pinch"}`,
    });
  // Approved, never confirmed, and its time has passed today.
  for (const p of awaitingConfirm(db, brands, now)) {
    const r = db.prepare("SELECT external_id, scheduled_at FROM posts WHERE id = ?").get(p.id) as any;
    if (Date.parse(r.scheduled_at) < now.getTime())
      issues.push({ code: "post-missed", postId: p.id, text: `${r.external_id} (${p.localTime}) is waiting for your confirm; its time has passed` });
  }
  return issues;
}

/**
 * What the public /api/health endpoint says, for an uptime check outside the
 * Mac mini: only whether the app answers and whether the publisher is running.
 * No post ids, counts or names.
 */
export function liveness(db: DB, brands: BrandConfig[], now = new Date()): { ok: boolean; publisher: "ok" | "silent" | "off" } {
  if (!brands.some(publishesViaPinch)) return { ok: true, publisher: "off" };
  const silent = publishHealth(db, brands, now).some((i) => i.code === "publisher-silent");
  return { ok: !silent, publisher: silent ? "silent" : "ok" };
}
