import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import type { DB } from "./db";
import { setStatus } from "./health";

/**
 * Nightly copy of Pinch's database, kept somewhere other than the Mac mini's
 * own disk (a Dropbox folder outside the brand folders is enough).
 *
 * The copy is made with SQLite's online backup, so the app, importer and
 * publisher keep running. Each copy is checked (integrity_check) before it is
 * kept, gzipped (the disk is tight), and copies older than `keepDays` are removed.
 */

const NAME = /^pinch-(\d{4}-\d{2}-\d{2})\.db\.gz$/;

export interface BackupResult {
  file: string;
  bytes: number;
  posts: number;
  removed: string[];
}

/** One line on what a database holds, so a restore can be checked by eye. */
function summary(file: string): { ok: boolean; problem?: string; posts: number } {
  const copy = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const check = copy.pragma("integrity_check", { simple: true }) as string;
    if (check !== "ok") return { ok: false, problem: check, posts: 0 };
    const posts = (copy.prepare("SELECT COUNT(*) AS n FROM posts").get() as { n: number }).n;
    return { ok: true, posts };
  } finally {
    copy.close();
  }
}

function tmpFile(tag: string) {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pinch-backup-")), `${tag}.db`);
}

export async function backupDb(db: DB, destDir: string, opts: { keepDays?: number; now?: Date } = {}): Promise<BackupResult> {
  const now = opts.now ?? new Date();
  const keepDays = opts.keepDays ?? 30;
  if (!fs.existsSync(destDir)) throw new Error(`Backup folder ${destDir} doesn't exist`);

  const tmp = tmpFile("pinch");
  try {
    await db.backup(tmp);
    const s = summary(tmp);
    if (!s.ok) throw new Error(`The copy failed its integrity check: ${s.problem}`);

    const day = now.toISOString().slice(0, 10);
    const file = path.join(destDir, `pinch-${day}.db.gz`);
    // Write next to the target and rename, so a half-written file never looks like a backup.
    const part = `${file}.part`;
    fs.writeFileSync(part, zlib.gzipSync(fs.readFileSync(tmp), { level: 9 }));
    fs.renameSync(part, file);

    const cutoff = now.getTime() - keepDays * 86400_000;
    const removed: string[] = [];
    for (const f of fs.readdirSync(destDir)) {
      const m = NAME.exec(f);
      if (m && Date.parse(`${m[1]}T00:00:00Z`) < cutoff) {
        fs.unlinkSync(path.join(destDir, f));
        removed.push(f);
      }
    }
    const bytes = fs.statSync(file).size;
    setStatus(db, "backup.last_ok", now.toISOString(), now);
    return { file, bytes, posts: s.posts, removed };
  } finally {
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}

/** Unpack a backup to a temporary file and check it opens: a restore drill that changes nothing. */
export function verifyBackup(file: string): { ok: boolean; problem?: string; posts: number } {
  const tmp = tmpFile("verify");
  try {
    fs.writeFileSync(tmp, zlib.gunzipSync(fs.readFileSync(file)));
    return summary(tmp);
  } catch (e) {
    return { ok: false, problem: (e as Error).message, posts: 0 };
  } finally {
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  }
}
