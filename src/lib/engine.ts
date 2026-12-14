import type { DB } from "./db";
import type { BrandConfig } from "./brands";
import { postizFromEnv } from "./postiz";
import { graphFromEnv } from "./meta/graph";
import { OutboxFiles } from "./mediaPrep";
import { MetaProvider } from "./providers/meta";
import type { Providers } from "./publish";

/** True when any channel uses Pinch's own engine, or any page is already connected to it. */
export function usesMeta(db: DB, brands: BrandConfig[]): boolean {
  if (brands.some((b) => b.channels.some((c) => c.provider === "meta"))) return true;
  return !!db.prepare("SELECT 1 FROM channel_credentials WHERE provider = 'meta' LIMIT 1").get();
}

/** The engines this machine can use, from its environment. */
export function providersFromEnv(db: DB, brands: BrandConfig[], env: NodeJS.ProcessEnv = process.env): Providers {
  return {
    postiz: postizFromEnv(env),
    meta: usesMeta(db, brands) ? new MetaProvider(db, graphFromEnv(env), new OutboxFiles(env.PINCH_PUBLIC_URL?.trim() ?? "")) : null,
  };
}

const CHECK_EVERY_MS = 30 * 60_000;

/**
 * Every half hour, check each channel on Pinch's own engine (and each page
 * connected ahead of a switch): login still good, still the right page,
 * Instagram's daily quota not used up. Problems show on the inbox and go to
 * Telegram well before a slot, not at it.
 */
export async function checkMetaChannels(db: DB, provider: Providers["meta"], now = new Date(), force = false): Promise<number> {
  if (!provider) return 0;
  const last = db.prepare("SELECT value FROM app_status WHERE key = 'meta.last_check'").get() as { value: string } | undefined;
  if (!force && last && now.getTime() - Date.parse(last.value) < CHECK_EVERY_MS) return 0;
  const rows = db
    .prepare(
      `SELECT c.id, c.key, c.platform, c.name FROM channels c LEFT JOIN channel_credentials k ON k.channel_id = c.id
       WHERE c.active = 1 AND (c.provider = 'meta' OR k.channel_id IS NOT NULL)`,
    )
    .all() as { id: number; key: string; platform: string; name: string }[];
  for (const c of rows) {
    try {
      await provider.checkChannel({ channelId: c.id, key: c.key, platform: c.platform, name: c.name });
    } catch {
      // Meta unreachable this time: leave the last result as it is.
    }
  }
  db.prepare(
    `INSERT INTO app_status (key, value, updated_at) VALUES ('meta.last_check', ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(now.toISOString(), now.toISOString());
  return rows.length;
}
