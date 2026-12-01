/**
 * Pinch's publisher: sends confirmed posts to Postiz and keeps their status up to date.
 *
 *   npm run publish              # one run (the LaunchAgent does this every minute)
 *   npm run publish -- --dry-run # say what it would send or pull, change nothing
 *   npm run publish -- check     # test the Postiz key and check every channel id against Postiz
 *   npm run publish -- check --draft [brand]
 *                                # also a full round-trip per channel: upload a test image, create a
 *                                # Postiz DRAFT (never published), find it, delete it
 *
 * Postiz settings: POSTIZ_API_URL and POSTIZ_API_KEY, from Pinch's .env or, like
 * the old scripts, from ~/.config/nest-postiz/env.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb } from "../src/lib/db";
import { loadBrandConfig, syncBrands } from "../src/lib/brands";
import { postizFromEnv } from "../src/lib/postiz";
import { integrationProblem, publishesViaPinch, runPublisher } from "../src/lib/publish";
import { publishHealth, recordRun } from "../src/lib/health";
import { sendAlerts, telegramFromEnv } from "../src/lib/alerts";
import { selfTest } from "../src/lib/selftest";

function loadEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !m[2] || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
loadEnv(path.join(process.cwd(), ".env"));
loadEnv(path.join(os.homedir(), ".config", "nest-postiz", "env"));

const args = process.argv.slice(2);
const brands = loadBrandConfig();
const api = postizFromEnv();

async function check(): Promise<boolean> {
  if (!api) {
    console.log("POSTIZ_API_URL and POSTIZ_API_KEY aren't set (in .env or ~/.config/nest-postiz/env).");
    return false;
  }
  const live = new Map((await api.integrations()).map((i) => [i.id, i]));
  console.log(`Postiz answered: ${live.size} channels.`);
  let ok = true;
  for (const b of brands) {
    console.log(`\n${b.name} (${publishesViaPinch(b) ? "posts through Pinch" : "old pipeline; Pinch only reads"})`);
    for (const c of b.channels) {
      if (c.active === false) {
        console.log(`  ${c.key}: off in config`);
        continue;
      }
      if (!c.postizIntegrationId && !publishesViaPinch(b)) {
        console.log(`  ${c.key}: no Postiz id yet (fine while this page is on the old pipeline)`);
        continue;
      }
      const problem = integrationProblem(
        { key: c.key, platform: c.platform, name: c.name, integrationId: c.postizIntegrationId },
        b.slug,
        brands,
        live,
      );
      const it = c.postizIntegrationId ? live.get(c.postizIntegrationId) : undefined;
      console.log(`  ${c.key}: ${problem ?? `ok (${it?.identifier} "${it?.name}")`}`);
      if (problem) ok = false;
    }
  }
  return ok;
}

async function main() {
  if (args[0] === "check") {
    const ok = await check();
    if (!ok || !args.includes("--draft") || !api) return ok ? 0 : 1;
    const only = args.filter((a) => !a.startsWith("-") && a !== "check");
    console.log("\nDraft round-trip (nothing is published):");
    const results = await selfTest(api, brands, { only });
    for (const r of results) console.log(`  ${r.key}: ${r.ok ? "ok" : "FAILED"} ${r.detail}`);
    return results.every((r) => r.ok) ? 0 : 1;
  }
  if (!api) {
    console.log("Postiz isn't set up (POSTIZ_API_URL / POSTIZ_API_KEY); nothing sent.");
    return brands.some(publishesViaPinch) ? 1 : 0;
  }
  const db = openDb(process.env.PINCH_DB_PATH || "./data/pinch.db");
  syncBrands(db, brands);
  const dryRun = args.includes("--dry-run");
  try {
    let s;
    try {
      s = await runPublisher(db, api, { brands, dryRun });
      if (!dryRun) recordRun(db, { ok: true });
    } catch (e) {
      if (!dryRun) recordRun(db, { ok: false, error: (e as Error).message });
      throw e;
    } finally {
      if (!dryRun) {
        const base = process.env.PINCH_PUBLIC_URL;
        const sent = await sendAlerts(db, publishHealth(db, brands), telegramFromEnv(), {
          link: base ? (id) => `${base.replace(/\/$/, "")}/posts/${id}` : undefined,
        });
        for (const t of sent) console.log(`ALERT ${t.replace(/\n/g, " ")}`);
      }
    }
    const lines = [...s.pulled, ...s.sent.map((x) => `SENT ${x}`), ...s.wouldSend.map((x) => `WOULD SEND ${x}`), ...s.failed.map((x) => `FAILED ${x}`)];
    if (s.synced) lines.unshift(`Updated ${s.synced} from Postiz`);
    if (lines.length) console.log(`${new Date().toISOString()}\n${lines.join("\n")}`);
    return s.failed.length ? 1 : 0;
  } finally {
    db.close();
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`publish failed: ${(e as Error).message}`);
    process.exit(1);
  },
);
