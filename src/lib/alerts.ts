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

/**
 * The publisher can't report its own silence, so the importer (its own
 * LaunchAgent, every 15 minutes) does: once when it goes quiet, again only
 * after it has run since.
 */
export async function watchPublisher(db: DB, issues: HealthIssue[], send: Send | null, now = new Date()) {
  if (!send) return null;
  const silent = issues.find((i) => i.code === "publisher-silent");
  const key = "watchdog.publisher-silent";
  if (!silent) {
    db.prepare("DELETE FROM app_status WHERE key = ?").run(key);
    return null;
  }
  if (db.prepare("SELECT 1 FROM app_status WHERE key = ?").get(key)) return null;
  const text = `Pinch: ${silent.text}. Confirmed posts won't go out until it runs again.`;
  try {
    await send(text);
    db.prepare("INSERT INTO app_status (key, value, updated_at) VALUES (?, 'sent', ?)").run(key, now.toISOString());
    return text;
  } catch {
    return null;
  }
}

/**
 * The morning nudge: between 08:00 and noon on a day with posts waiting for
 * their day-of confirm, one message with the count and a link to Today. Once a day.
 */
export async function morningNudge(
  db: DB,
  waiting: { localDate: string; localTime: string; brandName: string }[],
  send: Send | null,
  opts: { today: string; hour: number; base?: string; now?: Date; at?: number },
) {
  const at = opts.at ?? 8;
  if (!send || opts.hour < at || opts.hour >= at + 4) return null;
  const key = `nudge.${opts.today}`;
  if (db.prepare("SELECT 1 FROM app_status WHERE key = ?").get(key)) return null;
  db.prepare("DELETE FROM app_status WHERE key LIKE 'nudge.%'").run();
  const todays = waiting.filter((w) => w.localDate === opts.today);
  const mark = () =>
    db.prepare("INSERT INTO app_status (key, value, updated_at) VALUES (?, ?, ?)").run(key, String(todays.length), (opts.now ?? new Date()).toISOString());
  if (!todays.length) {
    mark();
    return null;
  }
  const list = todays.map((w) => `${w.localTime} ${w.brandName}`).join(", ");
  const text =
    `Pinch: ${todays.length} ${todays.length === 1 ? "post goes" : "posts go"} out today and ${todays.length === 1 ? "needs" : "need"} your confirm (${list}).` +
    (opts.base ? `\n${opts.base.replace(/\/$/, "")}/today` : "");
  try {
    await send(text);
    mark();
    return text;
  } catch {
    return null; // Try again next run.
  }
}
