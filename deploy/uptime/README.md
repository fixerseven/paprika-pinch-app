# Uptime check (outside the Mac mini)

The publisher's heartbeat and the importer's watchdog run on the Mac mini, so they can't report the Mac mini itself being off, asleep, or cut off from the internet. This Cloudflare Worker can: every 5 minutes it asks `https://pinch.hellopaprika.com/api/health`. After two failures in a row it sends one Telegram message, and one more when Pinch is back.

`/api/health` is public and says only `{ ok, publisher }`: 200 when fine, 503 when the publisher hasn't run for 5 minutes. No post names, ids or counts.

Free on Cloudflare's Workers plan (cron triggers and a small KV namespace are included). Set up once, after the Telegram bot exists (roadmap A9):

```bash
cd deploy/uptime
npx wrangler login
npx wrangler kv namespace create STATE        # paste the id into wrangler.toml
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
npx wrangler deploy
curl https://pinch-uptime.<your-account>.workers.dev   # one check by hand
```

To stop it: `npx wrangler delete pinch-uptime`.
