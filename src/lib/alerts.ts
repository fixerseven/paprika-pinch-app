import type { DB } from "./db";
import type { HealthIssue } from "./health";

/**
 * Tell Nath on Telegram when publishing needs a look: a post that didn't go
 * out, a confirm that hasn't reached Postiz, a missed confirm, a publisher error.
 * Each problem is sent once; when it clears, it can be sent again later.
 * Off unless PINCH_TELEGRAM_BOT_TOKEN and PINCH_TELEGRAM_CHAT_ID are set.
 */

type Send = (text: string) => Promise<void>;

export function telegramFromEnv(env: NodeJS.ProcessEnv = process.env): Send | null {
  const token = env.PINCH_TELEGRAM_BOT_TOKEN;
  const chat = env.PINCH_TELEGRAM_CHAT_ID;
  if (!token || !chat) return null;
  return async (text) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Telegram said ${res.status}`);
  };
}

const keyOf = (i: HealthIssue) => `alert.${i.code}.${i.postId ?? i.channelKey ?? ""}`;

export async function sendAlerts(db: DB, issues: HealthIssue[], send: Send | null, opts: { link?: (postId: number) => string; now?: Date } = {}) {
  if (!send) return [];
  const now = (opts.now ?? new Date()).toISOString();
  // The publisher's own silence can't be reported by the publisher.
  const current = issues.filter((i) => i.code !== "publisher-silent");
  const keys = new Set(current.map(keyOf));
  for (const r of db.prepare("SELECT key FROM app_status WHERE key LIKE 'alert.%'").all() as { key: string }[])
    if (!keys.has(r.key)) db.prepare("DELETE FROM app_status WHERE key = ?").run(r.key);
  const sent: string[] = [];
  for (const i of current) {
    const k = keyOf(i);
    if (db.prepare("SELECT 1 FROM app_status WHERE key = ?").get(k)) continue;
    const text = `Pinch: ${i.text}${i.postId && opts.link ? `\n${opts.link(i.postId)}` : ""}`;
    try {
      await send(text);
      db.prepare("INSERT INTO app_status (key, value, updated_at) VALUES (?, 'sent', ?)").run(k, now);
      sent.push(text);
    } catch {
      // Try again next run.
    }
  }
  return sent;
}
