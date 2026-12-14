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
  code: "publisher-silent" | "publisher-error" | "post-failed" | "post-stuck" | "post-missed";
  text: string;
  postId?: number;
}

/** The publisher should run every minute; after this long without a run, say so. */
const SILENT_MS = 5 * 60_000;
/** A confirmed post should reach Postiz on the next run; after this long, say so. */
const STUCK_MS = 10 * 60_000;

export function publishHealth(db: DB, brands: BrandConfig[], now = new Date()): HealthIssue[] {
  const issues: HealthIssue[] = [];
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

  // Confirmed a while ago but still not in Postiz.
  for (const r of db
    .prepare(
      `SELECT p.id, p.external_id, MAX(d.created_at) AS at FROM posts p JOIN brands b ON b.id = p.brand_id
       JOIN decisions d ON d.post_id = p.id AND d.version_id = p.current_version_id AND d.action = 'confirm' AND d.undone_at IS NULL
       WHERE ${inPinch} AND p.state = 'approved' GROUP BY p.id`,
    )
    .all(...pinch) as any[])
    if (now.getTime() - Date.parse(r.at) > STUCK_MS && hasConfirm(db, r.id))
      issues.push({ code: "post-stuck", postId: r.id, text: `${r.external_id} was confirmed but hasn't reached Postiz yet` });
  // Approved, never confirmed, and its time has passed today.
  for (const p of awaitingConfirm(db, brands, now)) {
    const r = db.prepare("SELECT external_id, scheduled_at FROM posts WHERE id = ?").get(p.id) as any;
    if (Date.parse(r.scheduled_at) < now.getTime())
      issues.push({ code: "post-missed", postId: p.id, text: `${r.external_id} (${p.localTime}) is waiting for your confirm; its time has passed` });
  }
  return issues;
}
