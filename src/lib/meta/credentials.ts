import type { DB } from "../db";
import { seal, unseal } from "../secrets";

export interface Credential {
  channelId: number;
  accountId: string;
  accountName: string;
  pageId: string | null;
  token: string | null; // null when it can't be decrypted on this machine
  tokenExpiresAt: string | null;
  problem: string | null;
  checkedAt: string | null;
}

export function getCredential(db: DB, channelId: number, provider = "meta"): Credential | null {
  const r = db
    .prepare(
      `SELECT channel_id, account_id, account_name, page_id, token_enc, token_expires_at, problem, checked_at
       FROM channel_credentials WHERE channel_id = ? AND provider = ?`,
    )
    .get(channelId, provider) as any;
  if (!r) return null;
  return {
    channelId: r.channel_id,
    accountId: r.account_id,
    accountName: r.account_name,
    pageId: r.page_id,
    token: unseal(r.token_enc),
    tokenExpiresAt: r.token_expires_at,
    problem: r.problem,
    checkedAt: r.checked_at,
  };
}

export function saveCredential(
  db: DB,
  c: { channelId: number; provider?: string; accountId: string; accountName: string; pageId: string | null; token: string; tokenExpiresAt?: string | null; scopes?: string | null; by: string; metaUserId?: string | null },
  now = new Date(),
) {
  const provider = c.provider ?? "meta";
  db.transaction(() => {
    // One account, one channel: moving a page to another channel releases it first.
    const other = db
      .prepare("SELECT channel_id FROM channel_credentials WHERE provider = ? AND account_id = ? AND channel_id <> ?")
      .get(provider, c.accountId, c.channelId) as { channel_id: number } | undefined;
    if (other) throw new Error(`That account is already connected to another channel (${other.channel_id}); disconnect it there first`);
    db.prepare(
      `INSERT INTO channel_credentials (channel_id, provider, account_id, account_name, page_id, token_enc, token_expires_at, scopes, connected_by, connected_at, checked_at, problem, meta_user_id)
       VALUES (@channelId, @provider, @accountId, @accountName, @pageId, @tokenEnc, @exp, @scopes, @by, @now, NULL, NULL, @metaUserId)
       ON CONFLICT (channel_id) DO UPDATE SET provider = excluded.provider, account_id = excluded.account_id,
         account_name = excluded.account_name, page_id = excluded.page_id, token_enc = excluded.token_enc,
         token_expires_at = excluded.token_expires_at, scopes = excluded.scopes, connected_by = excluded.connected_by,
         connected_at = excluded.connected_at, checked_at = NULL, problem = NULL, meta_user_id = excluded.meta_user_id`,
    ).run({
      channelId: c.channelId,
      provider,
      accountId: c.accountId,
      accountName: c.accountName,
      pageId: c.pageId,
      tokenEnc: seal(c.token),
      exp: c.tokenExpiresAt ?? null,
      scopes: c.scopes ?? null,
      by: c.by,
      metaUserId: c.metaUserId ?? null,
      now: now.toISOString(),
    });
    db.prepare("UPDATE channels SET token_expires_at = ? WHERE id = ?").run(c.tokenExpiresAt ?? null, c.channelId);
  })();
}

export function recordCheck(db: DB, channelId: number, problem: string | null, now = new Date()) {
  db.prepare("UPDATE channel_credentials SET checked_at = ?, problem = ? WHERE channel_id = ?").run(now.toISOString(), problem, channelId);
}

export function disconnect(db: DB, channelId: number) {
  db.prepare("DELETE FROM channel_credentials WHERE channel_id = ?").run(channelId);
}
