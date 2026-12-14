import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb, type DB } from "@/lib/db";
import { loadBrandConfig, syncBrands } from "@/lib/brands";
import { backupDb, verifyBackup } from "@/lib/backup";
import { publishHealth } from "@/lib/health";

let dir: string;
let dest: string;
let db: DB;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinch-test-"));
  dest = path.join(dir, "backups");
  fs.mkdirSync(dest);
  db = openDb(path.join(dir, "pinch.db"));
  syncBrands(db, loadBrandConfig());
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("nightly backup", () => {
  it("writes a gzipped copy that restores, and records when it last worked", async () => {
    const now = new Date("2026-12-15T19:30:00Z");
    const r = await backupDb(db, dest, { now });
    expect(path.basename(r.file)).toBe("pinch-2026-12-15.db.gz");
    expect(fs.existsSync(`${r.file}.part`)).toBe(false);
    const v = verifyBackup(r.file);
    expect(v).toEqual({ ok: true, posts: 0 });
    const status = db.prepare("SELECT value FROM app_status WHERE key = 'backup.last_ok'").get() as { value: string };
    expect(status.value).toBe(now.toISOString());
  });

  it("removes copies older than the keep window and leaves other files alone", async () => {
    for (const f of ["pinch-2026-10-01.db.gz", "pinch-2026-12-01.db.gz", "notes.txt"]) fs.writeFileSync(path.join(dest, f), "x");
    const r = await backupDb(db, dest, { now: new Date("2026-12-15T19:30:00Z"), keepDays: 30 });
    expect(r.removed).toEqual(["pinch-2026-10-01.db.gz"]);
    expect(fs.readdirSync(dest).sort()).toEqual(["notes.txt", "pinch-2026-12-01.db.gz", "pinch-2026-12-15.db.gz"]);
  });

  it("refuses a folder that isn't there", async () => {
    await expect(backupDb(db, path.join(dir, "nope"))).rejects.toThrow(/doesn't exist/);
  });

  it("says a file that isn't a backup failed the drill", () => {
    const bad = path.join(dest, "pinch-2026-12-14.db.gz");
    fs.writeFileSync(bad, "not gzip");
    expect(verifyBackup(bad).ok).toBe(false);
  });

  it("flags a stale backup on the inbox once backups have run here", async () => {
    const brands = loadBrandConfig();
    expect(publishHealth(db, brands, new Date("2026-12-15T00:00:00Z")).some((i) => i.code === "backup-stale")).toBe(false);
    await backupDb(db, dest, { now: new Date("2026-12-15T19:30:00Z") });
    expect(publishHealth(db, brands, new Date("2026-12-16T19:30:00Z")).some((i) => i.code === "backup-stale")).toBe(false);
    const late = publishHealth(db, brands, new Date("2026-12-17T08:00:00Z")).find((i) => i.code === "backup-stale");
    expect(late?.text).toBe("The nightly backup hasn't worked since 2026-12-15");
  });
});
