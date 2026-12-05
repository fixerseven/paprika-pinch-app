import fs from "node:fs";
import path from "node:path";
import { hmac, sameString } from "./secrets";

/**
 * The outbox: copies of files that a network has to fetch by URL (Instagram
 * only takes media by URL). Each copy lives in data/outbox under a random-looking
 * name, and is reachable only through a signed link that expires, at
 * PINCH_PUBLIC_URL/api/outbox/<name>?e=…&s=…. Nothing else from the brand
 * folders is ever public.
 */

export const OUTBOX_NAME = /^[a-f0-9]{64}\.(jpg|mp4|mov)$/;
/** Instagram fetches within minutes; links stay valid long enough for a slow container. */
export const LINK_TTL_MS = 6 * 3600_000;
/** Copies are deleted after this. */
export const KEEP_MS = 2 * 86400_000;

export function outboxDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(env.PINCH_OUTBOX_DIR || path.join(path.dirname(path.resolve(env.PINCH_DB_PATH || "./data/pinch.db")), "outbox"));
}

export function signOutboxLink(base: string, name: string, now = Date.now(), env?: NodeJS.ProcessEnv): string {
  const e = Math.floor((now + LINK_TTL_MS) / 1000);
  return `${base.replace(/\/+$/, "")}/api/outbox/${name}?e=${e}&s=${hmac(`outbox.${name}.${e}`, env)}`;
}

export function verifyOutboxLink(name: string, e: string | null, s: string | null, now = Date.now(), env?: NodeJS.ProcessEnv): boolean {
  if (!OUTBOX_NAME.test(name) || !e || !s || !/^\d+$/.test(e)) return false;
  if (Number(e) * 1000 < now) return false;
  return sameString(s, hmac(`outbox.${name}.${e}`, env));
}

/** Delete outbox copies older than KEEP_MS. */
export function cleanOutbox(dir = outboxDir(), now = Date.now()): number {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!OUTBOX_NAME.test(f)) continue;
    const p = path.join(dir, f);
    if (now - fs.statSync(p).mtimeMs > KEEP_MS) {
      fs.rmSync(p, { force: true });
      n++;
    }
  }
  return n;
}
