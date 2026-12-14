import crypto from "node:crypto";

/**
 * Approver sign-in.
 *
 * PINCH_PASSCODE is the approver's passcode and PINCH_SECRET signs the cookie.
 * With no passcode set, everyone is the dev approver, but only outside
 * production: a production server without a passcode lets nobody in.
 * Makers use a separate bearer token, PINCH_MAKER_TOKEN, and can never decide.
 */
export const COOKIE = "pinch_session";
const DAYS = 30;

export function authEnabled(): boolean {
  return !!process.env.PINCH_PASSCODE;
}

/** No passcode and not production: local development, where everyone is the dev approver. */
export function devOpen(): boolean {
  return !authEnabled() && process.env.NODE_ENV !== "production";
}

export function approverName(): string {
  return process.env.PINCH_APPROVER_NAME || "nath";
}

function secret(): string {
  const s = process.env.PINCH_SECRET;
  if (!s || s.length < 16) throw new Error("PINCH_SECRET must be set (16+ characters) when PINCH_PASSCODE is set");
  return s;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** Constant-time string compare (hashes first, so lengths don't leak either). */
export function safeEqual(a: string, b: string): boolean {
  const h = (s: string) => crypto.createHash("sha256").update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

export function checkPasscode(given: string): boolean {
  const want = process.env.PINCH_PASSCODE ?? "";
  return !!want && safeEqual(given, want);
}

/** A same-site path to go to after sign-in, or the fallback. Refuses `//host` and `/\host`, which browsers treat as another site. */
export function safeNext(v: unknown, fallback = "/review"): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(?![\/\\])/.test(s) && !/[\x00-\x1f\\]/.test(s) ? s : fallback;
}

/** False when the request carries another site's Origin. Behind `tailscale serve`, compare with the host the phone used. */
export function sameOrigin(req: Request, requireOrigin = false): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return !requireOrigin;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function makeSession(name: string, now = Date.now()): { value: string; maxAge: number } {
  const exp = Math.floor(now / 1000) + DAYS * 86400;
  const payload = `${name}.${exp}`;
  return { value: `${payload}.${sign(payload)}`, maxAge: DAYS * 86400 };
}

/** The approver behind a cookie value, or null if it's missing, forged or expired. */
export function readSession(value: string | undefined, now = Date.now()): string | null {
  if (!authEnabled()) return devOpen() ? "dev" : null;
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [name, exp, sig] = parts;
  if (!safeEqual(sig, sign(`${name}.${exp}`))) return null;
  if (Number(exp) * 1000 < now) return null;
  return name;
}

/** True when `given` is the maker token. False when no token is set. */
export function isMakerToken(given: string): boolean {
  const token = process.env.PINCH_MAKER_TOKEN;
  return !!token && safeEqual(given, token);
}

/** The maker's self-chosen name from X-Pinch-Maker, cleaned. */
export function makerName(req: Request): string {
  return (req.headers.get("x-pinch-maker") ?? "maker").replace(/[^\w .-]/g, "").slice(0, 40) || "maker";
}

/** Name of the maker behind an Authorization header, or null. Makers may say who they are with X-Pinch-Maker. */
export function readMaker(req: Request): { ok: true; maker: string } | { ok: false; status: number; error: string } {
  if (!process.env.PINCH_MAKER_TOKEN)
    return { ok: false, status: 503, error: "The maker API is off on this server (PINCH_MAKER_TOKEN isn't set)" };
  const given = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!isMakerToken(given)) return { ok: false, status: 401, error: "Bad or missing maker token" };
  return { ok: true, maker: makerName(req) };
}
