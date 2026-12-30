import type { DB } from "./db";
import type { BrandConfig } from "./brands";
import { publishesViaPinch } from "./publish";
import { addDays, todayIn } from "./time";

/**
 * The publishing read-out: how a page did over a range of days, against the
 * Phase B exit rule ("no wrong, double or missed posts; every post had both yeses").
 * Read-only. Used by `npm run report` and the connector's publishing_report tool.
 */

export interface PageReport {
  brand: string;
  name: string;
  postsThroughPinch: boolean;
  planned: number;
  posted: number;
  failed: string[];
  /** Confirmed, its time passed, and it didn't go out: a Pinch failure. */
  missed: string[];
  /** Approved, but its time passed without the day-of confirm: nothing was sent, as designed. */
  notConfirmed: string[];
  /** Still in review, sent back or on hold when its time passed. */
  undecided: string[];
  stopped: string[];
  doublePosts: string[];
  withoutBothYeses: string[];
  /** Median hours from a version arriving to its yes, for versions approved in the range. */
  medianHoursToYes: number | null;
  clean: boolean;
}

export interface Report {
  from: string;
  to: string;
  pages: PageReport[];
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10;
};

export function publishingReport(db: DB, brands: BrandConfig[], opts: { from?: string; days?: number; now?: Date; brand?: string } = {}): Report {
  const now = opts.now ?? new Date();
  const tz = brands[0]?.timezone ?? "Asia/Manila";
  const days = opts.days ?? 7;
  const from = opts.from ?? addDays(todayIn(tz, now), -days);
  const to = addDays(from, days - 1);
  const pages: PageReport[] = [];

  for (const b of brands) {
    if (opts.brand && b.slug !== opts.brand) continue;
    const brow = db.prepare("SELECT id FROM brands WHERE slug = ?").get(b.slug) as { id: number } | undefined;
    if (!brow) continue;
    const posts = db
      .prepare(
        `SELECT id, external_id AS ext, state, scheduled_at AS at FROM posts
         WHERE brand_id = ? AND local_date BETWEEN ? AND ? AND state <> 'rejected' ORDER BY scheduled_at`,
      )
      .all(brow.id, from, to) as { id: number; ext: string; state: string; at: string }[];

    const r: PageReport = {
      brand: b.slug,
      name: b.name,
      postsThroughPinch: publishesViaPinch(b),
      planned: posts.length,
      posted: 0,
      failed: [],
      missed: [],
      notConfirmed: [],
      undecided: [],
      stopped: [],
      doublePosts: [],
      withoutBothYeses: [],
      medianHoursToYes: null,
      clean: false,
    };
    const GRACE_MS = 15 * 60_000;
    // A page on the old pipeline is sent by Postiz/Hermes, not Pinch: Pinch can't
    // see whether those went out, so count them as planned and judge nothing else.
    for (const p of r.postsThroughPinch ? posts : []) {
      const past = Date.parse(p.at) + GRACE_MS < now.getTime();
      const confirmed = !!db
        .prepare("SELECT 1 FROM decisions WHERE post_id = ? AND action = 'confirm' AND actor <> 'import' AND undone_at IS NULL LIMIT 1")
        .get(p.id);
      const stoppedByYou = !!db
        .prepare("SELECT 1 FROM decisions WHERE post_id = ? AND action = 'hold' AND comment = 'Stopped before posting' AND undone_at IS NULL LIMIT 1")
        .get(p.id);
      if (p.state === "published") r.posted++;
      else if (p.state === "failed") r.failed.push(p.ext);
      else if (p.state === "held" && stoppedByYou) r.stopped.push(p.ext);
      else if (past && (p.state === "approved" || p.state === "scheduled")) (confirmed ? r.missed : r.notConfirmed).push(p.ext);
      else if (past && (p.state === "review" || p.state === "revise" || p.state === "held")) r.undecided.push(p.ext);

      // Never twice: one live post per channel and part.
      const twice = db
        .prepare(
          `SELECT c.key, j.part, COUNT(*) AS n FROM publish_jobs j JOIN channels c ON c.id = j.channel_id
           WHERE j.post_id = ? AND j.source = 'pinch' AND j.status = 'published' GROUP BY j.channel_id, j.part HAVING n > 1`,
        )
        .all(p.id) as { key: string; part: string; n: number }[];
      for (const t of twice) r.doublePosts.push(`${p.ext} on ${t.key} ${t.part} (${t.n}×)`);

      // Every post Pinch sent had both yeses on the version it sent, given before it was sent.
      const sent = db
        .prepare("SELECT version_id AS v, MIN(created_at) AS at FROM publish_jobs WHERE post_id = ? AND source = 'pinch' AND status <> 'cancelled' GROUP BY version_id")
        .all(p.id) as { v: number | null; at: string }[];
      for (const s of sent) {
        const yes = (action: string) =>
          db
            .prepare(`SELECT 1 FROM decisions WHERE post_id = ? AND version_id = ? AND action = ? AND actor <> 'import' AND created_at <= ? LIMIT 1`)
            .get(p.id, s.v, action, s.at);
        if (s.v == null || !yes("approve") || !yes("confirm")) r.withoutBothYeses.push(p.ext);
      }
    }
    r.withoutBothYeses = [...new Set(r.withoutBothYeses)];

    const waits = db
      .prepare(
        `SELECT v.created_at AS made, MIN(d.created_at) AS yes FROM versions v
         JOIN decisions d ON d.version_id = v.id AND d.action = 'approve' AND d.actor <> 'import'
         JOIN posts p ON p.id = v.post_id
         WHERE p.brand_id = ? AND p.local_date BETWEEN ? AND ? GROUP BY v.id`,
      )
      .all(brow.id, from, to) as { made: string; yes: string }[];
    r.medianHoursToYes = median(waits.map((w) => Math.max(0, (Date.parse(w.yes) - Date.parse(w.made)) / 3600_000)));
    r.clean = r.postsThroughPinch && r.planned > 0 && !r.failed.length && !r.missed.length && !r.doublePosts.length && !r.withoutBothYeses.length;
    pages.push(r);
  }
  return { from, to, pages };
}

/** Plain-words summary, one paragraph per page. */
export function reportText(rep: Report): string {
  const lines = [`Pinch publishing, ${rep.from} to ${rep.to}`];
  for (const p of rep.pages) {
    lines.push("");
    lines.push(`${p.name}${p.postsThroughPinch ? "" : " (old pipeline; Pinch only reads)"}`);
    if (!p.postsThroughPinch) {
      lines.push(p.planned ? `  ${p.planned} planned. The old pipeline sends these, so Pinch doesn't judge them.` : "  No posts planned in these days.");
      continue;
    }
    if (!p.planned) {
      lines.push("  No posts planned in these days.");
      continue;
    }
    lines.push(`  ${p.planned} planned, ${p.posted} posted${p.medianHoursToYes != null ? `, ${p.medianHoursToYes} h median from ready to yes` : ""}`);
    const list = (label: string, xs: string[]) => xs.length && lines.push(`  ${label}: ${xs.join(", ")}`);
    list("Didn't go out", p.failed);
    list("Confirmed but didn't go out", p.missed);
    list("Not confirmed in time (nothing sent)", p.notConfirmed);
    list("Not decided in time", p.undecided);
    list("Stopped by you", p.stopped);
    list("POSTED TWICE", p.doublePosts);
    list("SENT WITHOUT BOTH YESES", p.withoutBothYeses);
    if (p.postsThroughPinch) lines.push(p.clean ? "  Clean: counts toward the two clean weeks." : "  Not clean.");
  }
  return lines.join("\n");
}

export interface CleanRun {
  /** Days in a row, counting back from yesterday, that had posts and were clean. Days with no posts are skipped. */
  cleanDays: number;
  /** The day that broke the run, if one did within the window. */
  brokenOn: string | null;
  /** What broke it, in a few words. */
  brokenBy: string | null;
}

/** The two-clean-weeks count for one page that posts through Pinch, over the last `windowDays` days. */
export function cleanRun(db: DB, brands: BrandConfig[], brand: string, opts: { now?: Date; windowDays?: number } = {}): CleanRun {
  const now = opts.now ?? new Date();
  const tz = brands[0]?.timezone ?? "Asia/Manila";
  const yesterday = addDays(todayIn(tz, now), -1);
  let cleanDays = 0;
  for (let i = 0; i < (opts.windowDays ?? 28); i++) {
    const day = addDays(yesterday, -i);
    const page = publishingReport(db, brands, { from: day, days: 1, now, brand }).pages[0];
    if (!page || !page.postsThroughPinch) return { cleanDays: 0, brokenOn: null, brokenBy: null };
    if (!page.planned) continue;
    if (!page.clean) {
      const why = [
        page.doublePosts.length && "posted twice",
        page.withoutBothYeses.length && "sent without both yeses",
        page.missed.length && "confirmed but didn't go out",
        page.failed.length && "didn't go out",
      ].filter(Boolean) as string[];
      return { cleanDays, brokenOn: day, brokenBy: why.join(", ") || "not clean" };
    }
    cleanDays++;
  }
  return { cleanDays, brokenOn: null, brokenBy: null };
}
