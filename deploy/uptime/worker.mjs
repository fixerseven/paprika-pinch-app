/**
 * Pinch uptime check, a Cloudflare Worker on a 5-minute cron. Lives outside the
 * Mac mini, so it notices when the Mac mini, the tunnel or the publisher stops.
 *
 * Asks PINCH_URL/api/health. Two failures in a row (10 minutes) send one
 * Telegram message; the first success after that sends "back". State is kept
 * in the KV namespace bound as STATE, so each outage is one message, not 288.
 *
 * Secrets (wrangler secret put): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
 * Vars (wrangler.toml): PINCH_URL.
 */
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(check(env));
  },
  // GET the worker's URL to run one check by hand and see the result.
  async fetch(_req, env) {
    return Response.json(await check(env));
  },
};

async function probe(url) {
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/api/health`, { signal: AbortSignal.timeout(15_000), cf: { cacheTtl: 0 } });
    if (res.ok) return { ok: true };
    let why = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.publisher === "silent") why = "the publisher hasn't run for over 5 minutes";
    } catch {
      if (res.status >= 520) why = `the Mac mini or its tunnel isn't answering (HTTP ${res.status})`;
    }
    return { ok: false, why };
  } catch (e) {
    return { ok: false, why: `no answer (${e?.name === "TimeoutError" ? "timed out" : e?.message ?? e})` };
  }
}

export async function check(env, send = telegram(env)) {
  const r = await probe(env.PINCH_URL);
  const prev = JSON.parse((await env.STATE.get("state")) ?? '{"fails":0,"alerted":false}');
  const next = r.ok ? { fails: 0, alerted: false } : { fails: prev.fails + 1, alerted: prev.alerted, why: r.why };
  let sent = null;
  if (!r.ok && next.fails >= 2 && !prev.alerted) {
    sent = `Pinch is down: ${r.why}. Confirmed posts won't go out until it's back. On the Mac mini: launchctl list | grep pinch`;
    next.alerted = true;
  } else if (r.ok && prev.alerted) {
    sent = "Pinch is back up.";
  }
  if (sent && send) await send(sent);
  await env.STATE.put("state", JSON.stringify(next));
  return { ...r, fails: next.fails, sent };
}

function telegram(env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return null;
  return async (text) => {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
    });
  };
}
