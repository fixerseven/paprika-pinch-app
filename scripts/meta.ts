/**
 * Pinch's own engine: connect Facebook Pages and Instagram accounts without the browser flow.
 *
 *   npm run meta -- connect        # paste a token (a Business Manager system-user token, or a user token
 *                                  # from the Graph API Explorer for Pinch's app); Pinch keeps only the Page tokens
 *   npm run meta -- status         # which channels are connected, and the last check
 *   npm run meta -- check          # check every connected channel now
 *   npm run meta -- disconnect <channel-key>
 *
 * The usual way is the browser: open Pinch → Channels → "Connect Facebook and Instagram".
 */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { openDb } from "../src/lib/db";
import { loadBrandConfig, syncBrands } from "../src/lib/brands";
import { graphFromEnv } from "../src/lib/meta/graph";
import { connectFromUserToken } from "../src/lib/meta/connect";
import { disconnect } from "../src/lib/meta/credentials";
import { checkMetaChannels, providersFromEnv } from "../src/lib/engine";

function loadEnv(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !m[2] || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
loadEnv(path.join(process.cwd(), ".env"));

async function ask(q: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((r) => rl.question(q, (a) => (rl.close(), r(a.trim()))));
}

async function main(): Promise<number> {
  const [cmd, arg] = process.argv.slice(2);
  const brands = loadBrandConfig();
  const db = openDb(process.env.PINCH_DB_PATH || "./data/pinch.db");
  try {
    syncBrands(db, brands);
    if (cmd === "connect") {
      const token = process.env.META_CONNECT_TOKEN || (await ask("Paste the token: "));
      if (!token) return 1;
      const r = await connectFromUserToken(db, graphFromEnv(), brands, token, process.env.PINCH_APPROVER_NAME || "nath");
      console.log(`Pages this token can see: ${r.pages}`);
      for (const c of r.connected) console.log(`  connected ${c}`);
      for (const n of r.notes) console.log(`  ${n}`);
      return r.connected.length ? 0 : 1;
    }
    if (cmd === "disconnect" && arg) {
      const ch = db.prepare("SELECT id FROM channels WHERE key = ?").get(arg) as { id: number } | undefined;
      if (!ch) return console.log(`No channel ${arg}`), 1;
      disconnect(db, ch.id);
      console.log(`Disconnected ${arg}. Its saved login is deleted from Pinch.`);
      return 0;
    }
    if (cmd === "check") {
      const n = await checkMetaChannels(db, providersFromEnv(db, brands).meta, new Date(), true);
      console.log(`Checked ${n} channel(s).`);
    }
    if (cmd === "status" || cmd === "check") {
      const rows = db
        .prepare(
          `SELECT c.key, c.provider, k.account_name, k.connected_at, k.checked_at, k.problem FROM channels c
           LEFT JOIN channel_credentials k ON k.channel_id = c.id WHERE c.platform IN ('facebook','instagram') ORDER BY c.key`,
        )
        .all() as any[];
      for (const r of rows)
        console.log(
          `  ${r.key} [${r.provider}]: ${r.account_name ? `connected to ${r.account_name}` : "not connected"}${r.checked_at ? `, checked ${r.checked_at.slice(0, 16)}Z: ${r.problem ?? "ok"}` : ""}`,
        );
      return rows.some((r) => r.provider === "meta" && (!r.account_name || r.problem)) ? 1 : 0;
    }
    console.log("Use: npm run meta -- connect | status | check | disconnect <channel-key>");
    return 1;
  } finally {
    db.close();
  }
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`meta: ${(e as Error).message}`);
    process.exit(1);
  },
);
