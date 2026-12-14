/**
 * Import the old post queues into Pinch (read-only on the queue folders).
 *
 *   npm run import            # every brand whose folder env var is set
 *   npm run import -- andar   # one brand
 */
import fs from "node:fs";
import path from "node:path";
import { loadScriptEnv } from "./env";
import { dbPath, openDb } from "../src/lib/db";
import { brandRoot, loadBrandConfig, syncBrands } from "../src/lib/brands";
import { importBrand } from "../src/lib/import/importer";
import { publishHealth } from "../src/lib/health";
import { telegramFromEnv, watchPublisher } from "../src/lib/alerts";
import { warmResized } from "../src/lib/resized";

loadScriptEnv();
const only = process.argv.slice(2);
const db = openDb(dbPath());
const brands = loadBrandConfig();
syncBrands(db, brands);

let failed = false;
for (const brand of brands) {
  if (only.length && !only.includes(brand.slug)) continue;
  const root = brandRoot(brand);
  if (!root) {
    console.log(`${brand.name}: skipped, ${brand.rootEnv} isn't set`);
    continue;
  }
  if (!fs.existsSync(path.resolve(root, brand.queue.csv))) {
    console.log(`${brand.name}: no queue file; its posts come in through the maker API or the Claude connector only`);
    continue;
  }
  try {
    const s = importBrand(db, brand, root);
    console.log(
      `${brand.name}: ${s.created} new, ${s.updated} updated, ${s.newVersions} new versions, ` +
        `${s.unchanged} unchanged, ${s.skipped.length} skipped`,
    );
    for (const sk of s.skipped) console.log(`  skipped row ${sk.row} ${sk.postId}: ${sk.reason}`);
    for (const w of s.warnings) console.log(`  warning: ${w}`);
  } catch (e) {
    failed = true;
    console.error(`${brand.name}: import failed: ${(e as Error).message}`);
  }
}
// Small copies of new photos, made now so nobody waits for them on the phone.
try {
  const w = await warmResized(db, brands);
  if (w.made || w.failed) console.log(`Photos: ${w.made} small copies made${w.failed ? `, ${w.failed} failed` : ""}`);
} catch (e) {
  console.error(`Photos: couldn't make small copies: ${(e as Error).message}`);
}
// The publisher can't report its own silence; this job runs on its own LaunchAgent, so it can.
const warned = await watchPublisher(db, publishHealth(db, brands), telegramFromEnv());
if (warned) console.log(`ALERT ${warned}`);
db.close();
process.exit(failed ? 1 : 0);
