/**
 * Nightly copy of Pinch's database (the LaunchAgent runs it at 03:30 Manila).
 *
 *   npm run backup                 # copy, check and gzip to PINCH_BACKUP_DIR; keep PINCH_BACKUP_KEEP_DAYS (30);
 *                                  # then trim data/*.log files over 5 MB (three old copies kept)
 *   npm run backup -- verify FILE  # restore drill: unpack a backup to a temp file and check it; changes nothing
 *
 * PINCH_BACKUP_DIR must be off this machine's disk in practice: a Dropbox folder
 * outside the brand folders. See docs/deploy.md for a real restore.
 */
import { loadScriptEnv } from "./env";
import { dbPath, openDb } from "../src/lib/db";
import { backupDb, verifyBackup } from "../src/lib/backup";
import { trimLogs } from "../src/lib/logs";
import path from "node:path";

loadScriptEnv();
const args = process.argv.slice(2);

async function main(): Promise<number> {
  if (args[0] === "verify") {
    if (!args[1]) {
      console.error("Usage: npm run backup -- verify <file.db.gz>");
      return 2;
    }
    const r = verifyBackup(args[1]);
    console.log(r.ok ? `ok: ${args[1]} opens and holds ${r.posts} posts` : `FAILED: ${r.problem}`);
    return r.ok ? 0 : 1;
  }
  const dest = process.env.PINCH_BACKUP_DIR?.trim();
  if (!dest) {
    console.error("PINCH_BACKUP_DIR isn't set (in .env); nothing copied.");
    return 1;
  }
  const keepDays = Number(process.env.PINCH_BACKUP_KEEP_DAYS) || 30;
  const db = openDb(dbPath());
  try {
    const r = await backupDb(db, dest, { keepDays });
    console.log(`${new Date().toISOString()} backup ok: ${r.file} (${Math.round(r.bytes / 1024)} KB, ${r.posts} posts)`);
    for (const f of r.removed) console.log(`  removed old copy ${f}`);
    // The LaunchAgents' logs live next to the database; keep them from filling the disk.
    for (const t of trimLogs(path.dirname(dbPath()))) console.log(`  trimmed log ${t}`);
    return 0;
  } finally {
    db.close();
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`${new Date().toISOString()} backup failed: ${(e as Error).message}`);
    process.exit(1);
  },
);
