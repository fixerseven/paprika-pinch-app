/**
 * The publishing read-out (Phase B: two clean weeks).
 *
 *   npm run report                          # the last 7 days, every page
 *   npm run report -- --days 14 andar       # the last 14 days, one page
 *   npm run report -- --from 2026-12-15 --days 7
 *   npm run report -- --json
 */
import { loadScriptEnv } from "./env";
import { dbPath, openDb } from "../src/lib/db";
import { loadBrandConfig } from "../src/lib/brands";
import { publishingReport, reportText } from "../src/lib/report";

loadScriptEnv();
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const brand = args.find((a, i) => !a.startsWith("--") && !["--from", "--days"].includes(args[i - 1] ?? ""));
const db = openDb(dbPath());
const rep = publishingReport(db, loadBrandConfig(), { from: opt("--from"), days: opt("--days") ? Number(opt("--days")) : undefined, brand });
console.log(args.includes("--json") ? JSON.stringify(rep, null, 2) : reportText(rep));
db.close();
