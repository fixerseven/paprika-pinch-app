import crypto from "node:crypto";
import type { DB } from "../db";
import { sameString } from "../secrets";

/**
 * Meta's data-deletion and deauthorize callbacks, and disconnecting a page by hand.
 *
 * When someone removes Pinch's app from their Facebook account, Meta POSTs a
 * `signed_request` (base64url signature + base64url JSON, HMAC-SHA256 with the
 * app secret) naming their app-scoped user id. Pinch deletes the logins that
 * user connected and, for data deletion, answers with a status URL and a code.
 * Pinch keeps nothing else from Facebook: no profile, friends or messages.
 */

export interface SignedRequest {
  user_id?: string;
  algorithm?: string;
  issued_at?: number;
}

export function parseSignedRequest(signed: string | null | undefined, appSecret: string): SignedRequest | null {
  if (!signed || !appSecret) return null;
  const [sig, body] = signed.split(".", 2);
  if (!sig || !body) return null;
  const want = crypto.createHmac("sha256", appSecret).update(body).digest("base64url");
  if (!sameString(sig.replace(/=+$/, ""), want)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SignedRequest;
    if (String(payload.algorithm ?? "").toUpperCase() !== "HMAC-SHA256") return null;
    return payload;
  } catch {
    return null;
  }
}

/** Delete every Meta login the given Facebook user connected, and record the request. */
export function forgetMetaUser(db: DB, userId: string, kind: "data-deletion" | "deauthorize", now = new Date()) {
  return db.transaction(() => {
    const removed = db.prepare("DELETE FROM channel_credentials WHERE provider = 'meta' AND meta_user_id = ?").run(userId).changes;
    const code = crypto.randomBytes(9).toString("base64url");
    db.prepare(
      "INSERT INTO deletion_requests (code, provider, kind, external_user, removed, received_at) VALUES (?, 'meta', ?, ?, ?, ?)",
    ).run(code, kind, userId, removed, now.toISOString());
    return { code, removed };
  })();
}

export function deletionStatus(db: DB, code: string) {
  return (
    (db.prepare("SELECT code, kind, removed, received_at AS receivedAt FROM deletion_requests WHERE code = ?").get(code) as
      | { code: string; kind: string; removed: number; receivedAt: string }
      | undefined) ?? null
  );
}

/**
 * Disconnect one channel's login by hand (Channels screen). Refused while a
 * post is mid-way out on that channel, so a half-made post isn't stranded.
 */
export function disconnectChannel(db: DB, channelKey: string, by: string, now = new Date()): { removed: boolean; error?: string } {
  return db.transaction(() => {
    const ch = db.prepare("SELECT id FROM channels WHERE key = ?").get(channelKey) as { id: number } | undefined;
    if (!ch) return { removed: false, error: "No such channel" };
    const busy = db
      .prepare(
        "SELECT 1 FROM publish_jobs WHERE channel_id = ? AND source = 'pinch' AND status = 'sending' LIMIT 1",
      )
      .get(ch.id);
    if (busy) return { removed: false, error: "A post is on its way out on this channel; stop it first, or wait until it's out" };
    const removed = db.prepare("DELETE FROM channel_credentials WHERE channel_id = ?").run(ch.id).changes > 0;
    if (removed)
      db.prepare(
        "INSERT INTO deletion_requests (code, provider, kind, external_user, removed, received_at) VALUES (?, 'meta', 'disconnect', ?, 1, ?)",
      ).run(crypto.randomBytes(9).toString("base64url"), `${by}:${channelKey}`, now.toISOString());
    return { removed };
  })();
}
