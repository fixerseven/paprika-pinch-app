import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { loadBrandConfig, syncBrands, type BrandConfig } from "@/lib/brands";
import { decide } from "@/lib/review";
import { submitPost } from "@/lib/maker";
import { confirmPost, stopPost } from "@/lib/publish";
import { cleanRun, publishingReport, reportText } from "@/lib/report";

const FIX = path.join(__dirname, "fixtures");
const DAY = "2026-11-20";
const MORNING = new Date("2026-11-20T00:30:00Z"); // 08:30 Manila
const NIGHT = new Date("2026-11-20T15:00:00Z"); // 23:00 Manila
let db: DB;
let brands: BrandConfig[];

function post(ext: string, time: string) {
  const r = submitPost(
    db,
    brands,
    { brand: "andar", externalId: ext, date: DAY, time, title: ext, caption: "Come.", media: [{ part: "feed", path: "Posts/Test/feed/a29 1 - feed.png" }] },
    { maker: "ac", root: (b) => path.join(FIX, b.slug), now: new Date("2026-11-19T02:00:00Z") },
  );
  const v = (db.prepare("SELECT current_version_id AS v FROM posts WHERE id = ?").get(r.id) as any).v as number;
  db.prepare("UPDATE versions SET created_at = '2026-11-19T02:00:00.000Z' WHERE id = ?").run(v);
  return { id: r.id, v };
}
const approve = (p: { id: number; v: number }) => decide(db, p.id, "approve", { actor: "nath", versionId: p.v, now: new Date("2026-11-19T05:00:00Z") });
const confirm = (p: { id: number; v: number }) => confirmPost(db, p.id, { actor: "nath", versionId: p.v, brands, now: MORNING });
const chan = () => (db.prepare("SELECT id FROM channels WHERE key = 'andar-facebook'").get() as { id: number }).id;
function published(p: { id: number; v: number }, at = "2026-11-20T00:40:00.000Z") {
  db.prepare(
    "INSERT INTO publish_jobs (post_id, version_id, channel_id, part, remote_post_id, status, source, created_at) VALUES (?, ?, ?, 'feed', ?, 'published', 'pinch', ?)",
  ).run(p.id, p.v, chan(), `r-${p.id}-${p.v}`, at);
  db.prepare("UPDATE posts SET state = 'published' WHERE id = ?").run(p.id);
}

beforeEach(() => {
  db = openDb(":memory:");
  brands = loadBrandConfig().map((b) => (b.slug === "andar" ? { ...b, publishing: "pinch" as const } : b));
  syncBrands(db, brands);
});

describe("publishing report", () => {
  it("a day where every post had both yeses and went out once is clean", () => {
    const a = post("A40", "12:00");
    approve(a);
    confirm(a);
    published(a);
    const r = publishingReport(db, brands, { from: DAY, days: 1, now: NIGHT, brand: "andar" }).pages[0];
    expect(r).toMatchObject({ planned: 1, posted: 1, failed: [], missed: [], doublePosts: [], withoutBothYeses: [], clean: true, medianHoursToYes: 3 });
    expect(reportText({ from: DAY, to: DAY, pages: [r] })).toMatch(/Clean: counts toward the two clean weeks/);
  });

  it("names what breaks the rule: twice, without a confirm, confirmed but not out, failed", () => {
    // Pinch refuses this at every step; the report must still catch it if it ever happens.
    const first = post("A41", "12:00");
    approve(first);
    confirm(first);
    published(first);
    const v2 = (db
      .prepare("INSERT INTO versions (post_id, number, caption, content_hash, created_by) VALUES (?, 2, 'Come.', 'h2', 'ac') RETURNING id")
      .get(first.id) as { id: number }).id;
    db.prepare("INSERT INTO decisions (post_id, version_id, action, actor, created_at) VALUES (?, ?, 'approve', 'nath', '2026-11-20T00:50:00.000Z')").run(first.id, v2);
    db.prepare("INSERT INTO decisions (post_id, version_id, action, actor, created_at) VALUES (?, ?, 'confirm', 'nath', '2026-11-20T00:51:00.000Z')").run(first.id, v2);
    published({ id: first.id, v: v2 }, "2026-11-20T01:00:00.000Z");
    const noConfirm = post("A42", "12:00");
    approve(noConfirm);
    published(noConfirm); // sent with only the content yes: must never happen
    const stuck = post("A43", "19:00");
    approve(stuck);
    confirm(stuck);
    const bad = post("A44", "19:00");
    approve(bad);
    confirm(bad);
    db.prepare("UPDATE posts SET state = 'failed' WHERE id = ?").run(bad.id);
    const r = publishingReport(db, brands, { from: DAY, days: 1, now: NIGHT, brand: "andar" }).pages[0];
    expect(r.doublePosts).toEqual(["A41 on andar-facebook feed (2×)"]);
    expect(r.withoutBothYeses).toEqual(["A42"]);
    expect(r.missed).toEqual(["A43"]);
    expect(r.failed).toEqual(["A44"]);
    expect(r.clean).toBe(false);
    const text = reportText({ from: DAY, to: DAY, pages: [r] });
    expect(text).toMatch(/POSTED TWICE: A41/);
    expect(text).toMatch(/SENT WITHOUT BOTH YESES: A42/);
  });

  it("keeps Nath's own choices apart from failures", () => {
    const late = post("A45", "12:00");
    approve(late); // never confirmed: nothing sent, as designed
    const stopped = post("A46", "19:00");
    approve(stopped);
    confirm(stopped);
    stopPost(db, stopped.id, { actor: "nath", now: MORNING });
    post("A47", "12:00"); // still in review
    const r = publishingReport(db, brands, { from: DAY, days: 1, now: NIGHT, brand: "andar" }).pages[0];
    expect(r).toMatchObject({ notConfirmed: ["A45"], stopped: ["A46"], undecided: ["A47"], missed: [], failed: [], clean: true });
  });

  it("says when there was nothing to post", () => {
    const rep = publishingReport(db, brands, { from: DAY, days: 7, now: NIGHT, brand: "andar" });
    expect(rep.pages[0]).toMatchObject({ planned: 0, clean: false });
    expect(reportText(rep)).toMatch(/No posts planned in these days/);
  });

  it("doesn't judge a page that still posts through the old pipeline", () => {
    const a = post("A48", "12:00");
    approve(a); // never confirmed in Pinch: on the old pipeline that's normal
    const legacy = brands.map((b) => (b.slug === "andar" ? { ...b, publishing: undefined } : b));
    const rep = publishingReport(db, legacy, { from: DAY, days: 1, now: NIGHT, brand: "andar" });
    expect(rep.pages[0]).toMatchObject({ postsThroughPinch: false, planned: 1, notConfirmed: [], undecided: [], clean: false });
    const text = reportText(rep);
    expect(text).toMatch(/1 planned\. The old pipeline sends these/);
    expect(text).not.toMatch(/Not confirmed in time/);
  });

  it("counts clean posting days in a row, skipping empty days, until one breaks", () => {
    const a = post("A50", "12:00");
    approve(a);
    confirm(a);
    published(a);
    const dayAfter = new Date("2026-11-21T15:00:00Z");
    expect(cleanRun(db, brands, "andar", { now: dayAfter })).toEqual({ cleanDays: 1, brokenOn: null, brokenBy: null });
    const late = new Date("2026-11-24T15:00:00Z"); // three empty days later
    expect(cleanRun(db, brands, "andar", { now: late }).cleanDays).toBe(1);
    const b = post("A51", "19:00");
    approve(b);
    confirm(b);
    db.prepare("UPDATE posts SET state = 'failed' WHERE id = ?").run(b.id);
    expect(cleanRun(db, brands, "andar", { now: dayAfter })).toMatchObject({ cleanDays: 0, brokenOn: DAY, brokenBy: "didn't go out" });
    const legacy = brands.map((x) => (x.slug === "andar" ? { ...x, publishing: undefined } : x));
    expect(cleanRun(db, legacy, "andar", { now: dayAfter }).cleanDays).toBe(0);
  });
});

