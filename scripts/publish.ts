/**
 * Pinch's publisher: posts confirmed posts through Pinch's own engine (Meta) or
 * hands them to Postiz, and keeps their status up to date.
 *
 *   npm run publish              # one run (the LaunchAgent does this every minute)
 *   npm run publish -- --dry-run # say what it would send or pull, change nothing
 *   npm run publish -- check     # check every channel: Postiz ids against Postiz, Meta logins against Meta
 *   npm run publish -- check --draft [brand]
 *                                # also a round-trip per channel that posts nothing: a Postiz DRAFT
 *                                # (created, found, deleted); for Meta, an unpublished Facebook photo
 *                                # (uploaded, deleted) and an Instagram container (made, never published)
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
import { checkMetaChannels, providersFromEnv } from "../src/lib/engine";
import { graphFromEnv } from "../src/lib/meta/graph";
import { OutboxFiles } from "../src/lib/mediaPrep";
import { metaSelfTest } from "../src/lib/meta/selftest";
import { cleanOutbox } from "../src/lib/outbox";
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

const providerOf = (c: { provider?: string }) => c.provider ?? "postiz";

async function check(): Promise<boolean> {
  const db = openDb(process.env.PINCH_DB_PATH || "./data/pinch.db");
  syncBrands(db, brands);
  const providers = providersFromEnv(db, brands);
  let ok = true;
  try {
    const needPostiz = brands.some((b) => b.channels.some((c) => c.active !== false && providerOf(c) === "postiz" && c.postizIntegrationId));
    let live = new Map<string, Awaited<ReturnType<NonNullable<typeof api>["integrations"]>>[number]>();
    if (needPostiz) {
      if (!api) console.log("POSTIZ_API_URL and POSTIZ_API_KEY aren't set (in .env or ~/.config/nest-postiz/env).");
      else {
        live = new Map((await api.integrations()).map((i) => [i.id, i]));
        console.log(`Postiz answered: ${live.size} channels.`);
      }
    }
    for (const b of brands) {
      console.log(`\n${b.name} (${publishesViaPinch(b) ? "posts through Pinch" : "old pipeline; Pinch only reads"})`);
      for (const c of b.channels) {
        if (c.active === false) {
          console.log(`  ${c.key}: off in config`);
          continue;
        }
        const via = providerOf(c);
        let problem: string | null = null;
        let detail = "";
        if (via === "postiz") {
          if (!api) problem = "Postiz isn't set up";
          else {
            problem = integrationProblem({ key: c.key, platform: c.platform, name: c.name, integrationId: c.postizIntegrationId }, b.slug, brands, live);
            const it = c.postizIntegrationId ? live.get(c.postizIntegrationId) : undefined;
            detail = `${it?.identifier} "${it?.name}"`;
          }
        } else if (via === "meta") {
          const ch = db.prepare("SELECT id FROM channels WHERE key = ?").get(c.key) as { id: number };
          problem = providers.meta ? await providers.meta.checkChannel({ channelId: ch.id, key: c.key, platform: c.platform, name: c.name }) : "Pinch's own engine isn't set up";
          detail = "Pinch's own engine";
        } else problem = `${via} isn't built yet`;
        console.log(`  ${c.key} [${via}]: ${problem ?? `ok (${detail})`}`);
        if (problem) ok = false;
      }
    }
    if (providers.meta) {
      // Pages connected but not switched over yet: check them too, so they're ready before the switch.
      const spare = db
        .prepare(`SELECT c.id, c.key, c.platform, c.name FROM channel_credentials k JOIN channels c ON c.id = k.channel_id WHERE c.provider <> 'meta'`)
        .all() as { id: number; key: string; platform: string; name: string }[];
      if (spare.length) console.log("\nConnected to Pinch's own engine, not switched over yet:");
      for (const c of spare) {
        const problem = await providers.meta.checkChannel({ channelId: c.id, key: c.key, platform: c.platform, name: c.name });
        console.log(`  ${c.key}: ${problem ?? "ok"}`);
      }
    }
    if (args.includes("--draft")) {
      const only = args.filter((a) => !a.startsWith("-") && a !== "check");
      if (api && needPostiz) {
        console.log("\nPostiz draft round-trip (nothing is published):");
        const results = await selfTest(api, brands.map((b) => ({ ...b, channels: b.channels.filter((c) => providerOf(c) === "postiz") })), { only });
        for (const r of results) console.log(`  ${r.key}: ${r.ok ? "ok" : "FAILED"} ${r.detail}`);
        if (!results.every((r) => r.ok)) ok = false;
      }
      if (providers.meta) {
        console.log("\nMeta round-trip (nothing is posted):");
        const results = await metaSelfTest(db, graphFromEnv(), providers.meta, new OutboxFiles(process.env.PINCH_PUBLIC_URL?.trim() ?? ""), brands, { only });
        for (const r of results) console.log(`  ${r.key}: ${r.ok ? "ok" : "FAILED"} ${r.detail}`);
        if (!results.every((r) => r.ok || r.detail.startsWith("not connected"))) ok = false;
      }
    }
  } finally {
    db.close();
  }
  return ok;
}

async function main() {
  if (args[0] === "check") return (await check()) ? 0 : 1;
  const db = openDb(process.env.PINCH_DB_PATH || "./data/pinch.db");
  syncBrands(db, brands);
  const providers = providersFromEnv(db, brands);
  if (!providers.postiz && !providers.meta) {
    db.close();
    console.log("No engine is set up (Postiz, or Pinch's own engine); nothing sent.");
    return brands.some(publishesViaPinch) ? 1 : 0;
  }
  const dryRun = args.includes("--dry-run");
  try {
    let s;
    try {
      s = await runPublisher(db, providers, { brands, dryRun });
      if (!dryRun) {
        await checkMetaChannels(db, providers.meta);
        recordRun(db, { ok: true });
        cleanOutbox();
      }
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
    const lines = [...s.pulled, ...s.sent.map((x) => (x.startsWith("POSTED") ? x : `SENT ${x}`)), ...s.wouldSend.map((x) => `WOULD SEND ${x}`), ...s.failed.map((x) => `FAILED ${x}`)];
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
