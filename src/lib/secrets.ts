import crypto from "node:crypto";

/**
 * Encrypt channel tokens at rest (AES-256-GCM). The key comes from
 * PINCH_TOKEN_KEY, or else from PINCH_SECRET. Changing either makes stored
 * tokens unreadable: the channel check then says "reconnect".
 */
function key(env: NodeJS.ProcessEnv = process.env): Buffer {
  const base = env.PINCH_TOKEN_KEY || env.PINCH_SECRET;
  if (!base || base.length < 16) throw new Error("Set PINCH_SECRET (or PINCH_TOKEN_KEY), 16+ characters, before connecting channels");
  return crypto.createHash("sha256").update(`pinch-channel-tokens:${base}`).digest();
}

export function seal(plain: string, env?: NodeJS.ProcessEnv): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(env), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** The token, or null if it can't be read with this machine's key. */
export function unseal(sealed: string, env?: NodeJS.ProcessEnv): string | null {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const d = crypto.createDecipheriv("aes-256-gcm", key(env), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** HMAC for short-lived signed links and OAuth state. */
export function hmac(payload: string, env: NodeJS.ProcessEnv = process.env): string {
  const s = env.PINCH_SECRET;
  if (!s || s.length < 16) throw new Error("PINCH_SECRET must be set (16+ characters)");
  return crypto.createHmac("sha256", s).update(payload).digest("base64url");
}

export function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
