# Pinch

One place to approve every social post, for every brand and page. Nath swipes a post once to approve the content, then once more on the day it goes out. Nothing reaches Postiz without both.

Pinch imports the Andar and Nest post queues, shows every post on a Calendar, takes Nath's yes on each post, and (phase 3) sends confirmed posts to Postiz itself. Every page starts on the old pipeline (Postiz drafts, Hermes, the Dropbox queues, `andar yes`), where Pinch only reads. A page posts through Pinch only once it is switched over (see Publishing).

## Rules built in

- **Nothing posts without Nath's yes.** Pinch sends a post to Postiz only with both yeses on the same version: the content approval in Review, and the day-of confirm on the day it goes out. Both are checked again right before every call that creates a post in Postiz. A yes counts only for the exact version Nath saw: a new version from a maker goes back to review. Posts the old queue marked ready still show in Review as "Needs your yes" until Nath approves them in Pinch.
- **Never mix Andar and Nest.** Each brand reads only its own folder. Post ids must match the brand's pattern (`A…` for Andar, anything else for Nest), so an Andar id in Nest's queue is skipped, not imported. Media paths can't leave the brand folder, and the database refuses to point a post at another brand's channel.
- **Mac mini only.** Run it there, next to Postiz. Over Tailscale for the app, and through a Cloudflare Tunnel at pinch.hellopaprika.com for Claude (see Connect Claude). Every page and API needs the passcode or a token.

## Run it on the Mac mini

```bash
cp .env.example .env          # brand folders, passcode, secret, maker token
npm ci
npm run import                # reads both queues, read-only
npm run build && npm start    # http://localhost:3000/review
```

Or with Docker (brand folders mounted read-only):

```bash
export PINCH_ANDAR_ROOT=".../Nath Anthony Ybañez/Andar"
export PINCH_NEST_ROOT=".../Nath Anthony Ybañez/Nest Workspaces"
docker compose up -d --build
docker compose exec pinch npm run import
tailscale serve --bg --https=8445 http://127.0.0.1:3100
```

**Paprika** is the third page. It has no old queue: its posts come in only through the maker API or the Claude connector, with files under `Social/` in the `00 Paprika 2.0` Dropbox folder (`PINCH_PAPRIKA_ROOT`) and ids `PK01`, `PK02`… It goes to Instagram, Facebook and LinkedIn; their Postiz ids get filled in before Paprika switches to publishing through Pinch.

Run the import again whenever the queues change; it's safe to repeat. A cron every 15 minutes is fine. Posts a maker has sent through the maker API belong to Pinch from then on; the importer skips them.

## What the importer reads

For each brand in `config/brands.json`:

| File | Used for |
| --- | --- |
| `post-queue.csv` | One post per row: date, slot, title, feed/story/reel files (carousel slides split on `;`), caption reference, status, owner, notes |
| `postiz-state.json` | Which posts the old scripts already drafted or scheduled in Postiz, kept as legacy publish jobs |
| Caption `.md` files | The `## <post id>` section, without note lines (`**…`, `Status:`) |

How queue status maps to a Pinch state:

| Queue | Pinch |
| --- | --- |
| `posted…` | Posted |
| `dropped: …` | Dropped (the slot shows as empty) |
| anything, already scheduled in Postiz | Scheduled (flagged if the queue says otherwise) |
| `ready` | Approved (still waits for the day-of confirm once publishing exists) |
| `hold: …`, `check: …`, anything else | On hold, with the reason |

Card flags: check this fact today, Reel has no sound, Facebook story is manual, unfinished caption (`TBD`, `[PRICE`…), missing file, off-slot time, queue/Postiz mismatch, and drafts that still need the old `andar yes`.

## Review (phase 2)

The home screen is an inbox: what's waiting for review, what goes out today, and one quiet line each for posts with makers and posts on hold. One button, "Review N posts", opens `/review`.

`/review` shows one post at a time, soonest slot first: new and revised posts from makers, posts changed in the old queue after a decision, and ready posts with no yes yet. Approve is the only filled button; Send back sits beside it; Later and Drop are behind the ··· menu. Swipe right to approve, swipe left to send back with a note (so a slip never drops a post). Undo stays for 10 seconds. Keyboard: → approve, ← send back, `l` later, `u` undo. Channels, version and quieter notes sit behind "Details"; only flags that need a look (check a fact, no sound, missing file…) show on the screen. `/revisions` lists what's with makers, with the note.

Sign in with `PINCH_PASSCODE`. The session cookie lasts 30 days; five wrong tries lock that client out for five minutes.

## Maker API

Makers send posts with `Authorization: Bearer $PINCH_MAKER_TOKEN` and, optionally, `X-Pinch-Maker: <name>`. Makers can't approve anything.

```bash
curl -X POST https://<mac-mini>:8445/api/posts \
  -H "Authorization: Bearer $PINCH_MAKER_TOKEN" -H "X-Pinch-Maker: ac" \
  -H "Content-Type: application/json" -d '{
    "brand": "andar", "externalId": "A40", "date": "2026-11-20", "time": "12:00",
    "title": "Workshop open day", "caption": "…",
    "media": [{ "part": "feed", "path": "Posts/A40/a40 1 - feed.png" }],
    "checks": ["Confirm the Saturday date"], "note": "what changed (for a revision)"
  }'
```

- `media[].path` is relative to the brand's folder and must exist there. `part` is `feed`, `story` or `reel`.
- The id must match the brand's pattern. Sending an id that already exists adds a new version and puts it back in review. A post already scheduled or posted returns 409.
- `GET /api/posts?state=revise[&brand=andar]` lists posts sent back, with the latest note. `GET /api/posts/:id` returns one post with its versions and decisions.

## Connect Claude

Any Claude chat (claude.ai, the desktop and mobile apps, Claude Code) can use Pinch as a connector. The MCP server is part of the app at `/mcp`, so Pinch and its data stay on the Mac mini.

**Add it in Claude:** Settings → Connectors → Add custom connector → `https://pinch.hellopaprika.com/mcp`. Claude opens Pinch's sign-in; enter the passcode and press Allow. Connectors added on claude.ai show up in the desktop and mobile apps too. In Claude Code: `claude mcp add --transport http pinch https://pinch.hellopaprika.com/mcp`, then `/mcp` to sign in.

| Tool | What it does |
| --- | --- |
| `list_brands` | Brands, slots and channels |
| `list_posts` | The calendar for a date range, by slot, optionally one brand or state |
| `get_post` | One post in full: caption, files, versions, decisions; optionally its images |
| `review_queue` | What's waiting for Nath's yes |
| `list_sent_back` | Posts sent back, with the note |
| `submit_post` | Send a new post or a new version to Review (same rules as the maker API) |
| `decide_post` | Approve (the exact version), drop, send back with a note, or undo. Approver only |
| `publishing_report` | How publishing went over a range of days, per page, against the two-clean-weeks test. Approver only, read-only |

Nothing here schedules or publishes; that stays behind the day-of confirm. Each decision made from Claude is recorded with the app it came from (`decisions.via`). Makers can use the same endpoint with `Authorization: Bearer $PINCH_MAKER_TOKEN`: they get every tool except `decide_post`.

**Sign-in:** OAuth 2.1 with dynamic client registration and PKCE (`/.well-known/oauth-authorization-server`). Only someone who knows the passcode reaches the Allow screen. Access tokens last an hour; refresh tokens rotate, and reusing an old one ends that connection. Codes and tokens are stored only as hashes. Twenty wrong passcodes in an hour, from anywhere, pause sign-in for 15 minutes.

```bash
npm run connections              # who is connected
npm run connections revoke 3     # end one connection
npm run connections revoke-all
```

**Hosting:** a Cloudflare Tunnel on the Mac mini publishes `127.0.0.1:3100` at `pinch.hellopaprika.com` (hellopaprika.com is registered at Namecheap with DNS on Cloudflare). No port is opened on the Mac mini, and Tailscale keeps working. One-time setup, on the Mac mini:

```bash
deploy/cloudflare/setup-tunnel.sh   # Cloudflare sign-in in the browser, then the tunnel and its DNS record
echo 'PINCH_PUBLIC_URL=https://pinch.hellopaprika.com' >> .env
npm run build && launchctl kickstart -k gui/$(id -u)/com.paprika.pinch
```

## Publishing (phase 3)

Each channel picks its engine in `config/brands.json` with `"provider"`: `"postiz"` (the default, below) or `"meta"`, Pinch's own engine, which posts to Facebook Pages and Instagram itself through the Graph API: prepares 30 minutes before the slot, posts at the slot, settles anything unanswered by asking the network, and checks every channel every half hour. Set-up, how it works and why (what we learned from Postiz's and TryPost's issues): [docs/publishing-engine.md](docs/publishing-engine.md). Connected pages show under Inbox → Channels. No channel is on it yet.

How a post goes out once its page is switched over (through Postiz):

1. **Approve** in Review (the content yes, for that exact version).
2. **Confirm on the day.** On the morning of a post's day, the inbox says "Confirm N for today" and opens `/today`; each post's page also has "Confirm for 12:00 today". Confirming is only possible on the post's own day (Manila time), and only for the version approved.
3. **The publisher** (`npm run publish`, every minute from a LaunchAgent) uploads the files from the brand's own folder to Postiz and creates one scheduled Postiz post per channel and part, for the post's slot. A missed slot goes out two minutes after the confirm. Carousels keep their order, stories go to Instagram only and uncaptioned (Postiz can't post Facebook stories), Instagram gets `post_type` post or story.
4. **Status** comes back from Postiz on each run: Scheduled, then Posted (with a link) or Failed (with the reason).

Taking it back: **Stop, don't post** on the post's page (or Undo within 10 seconds of the confirm) moves it to On hold, and the next run deletes it from Postiz. A new version from a maker or the old queue does the same, and needs both yeses again. A post already live can't be stopped from Pinch.

Safety checks before anything is sent: the page must have `"publishing": "pinch"`; every channel id must exist in Postiz, be the platform it claims, and carry the page's name (the account name or profile in Postiz must match `name` in `config/brands.json`); a channel id set up for two brands is refused; files must exist inside the brand's folder; captions can't be empty or still hold `TBD`, `[PRICE`…; Threads captions must fit 500 characters. If one check fails, nothing for that post is sent. Each send is claimed in the database first, so a crash can never post twice: a clear "no" from Postiz shows "Try again"; a timeout asks Nath to check Postiz first.

**Set up on the Mac mini** (Postiz already runs there, at `http://localhost:4007/api`):

```bash
# The publisher reads POSTIZ_API_URL / POSTIZ_API_KEY from .env, or else from
# ~/.config/nest-postiz/env, which the old scripts already use.
npm run publish -- check          # tests the key and checks every channel id against Postiz
npm run publish -- check --draft  # plus a round-trip per channel: test image, Postiz DRAFT, found, deleted (nothing is published)
sed "s#__HOME__#$HOME#g" deploy/launchd/com.paprika.pinch-publish.plist > ~/Library/LaunchAgents/com.paprika.pinch-publish.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.paprika.pinch-publish.plist
```

**LaunchAgents.** `deploy/launchd/` has all four: the server (`com.paprika.pinch`, `next start` on 127.0.0.1:3100, started directly, not through npm), the importer (every 15 minutes), the publisher (every minute) and the nightly backup (03:30, see [docs/deploy.md](docs/deploy.md), which also covers deploying, rolling back and restoring). `npm run build` also compiles the scripts to `dist/*.mjs`, which the importer and publisher LaunchAgents run with plain `node` (about 50 ms a run instead of about 450 ms through npm and tsx). So after pulling, always `npm ci && npm run build` before restarting them. `npm run import` and `npm run publish` still work from the terminal.

**Keeping an eye on it.** The publisher records a heartbeat each run. The inbox shows a red line when it hasn't run for 5 minutes or hit an error, when a post didn't go out, when a confirmed post hasn't reached Postiz within 10 minutes, or when a post's time passed without a confirm. With `PINCH_TELEGRAM_BOT_TOKEN` and `PINCH_TELEGRAM_CHAT_ID` set, the same problems go to Telegram, once each. The importer (its own LaunchAgent) also says on Telegram when the publisher itself has gone quiet, which the publisher can't report. Between 08:00 and noon, on a day with posts waiting for their confirm, one morning message gives the count and a link to Today.

Nothing on the Mac mini can report the Mac mini itself being off, so `deploy/uptime/` has a Cloudflare Worker that checks the public `/api/health` every 5 minutes and sends Telegram one message per outage.

Setting up Telegram (once): message @BotFather, `/newbot`, copy the token; send your new bot any message, then open `https://api.telegram.org/bot<token>/getUpdates` and copy `chat.id`. Put both in `~/pinch/.env` as `PINCH_TELEGRAM_BOT_TOKEN` and `PINCH_TELEGRAM_CHAT_ID`, then `npm run publish -- alert-test` sends a test message. The publisher and importer pick the values up on their next run; restart the server too (`launchctl kickstart -k gui/$(id -u)/com.paprika.pinch`). The log is `data/publish.log` (it only writes when something happens).

With no page switched over, the publisher only keeps the status of Pinch's own Postiz posts up to date: it never touches legacy drafts.

**How a page is doing.** `npm run report` prints the last 7 days per page: planned, posted, didn't go out, confirmed but not posted, not confirmed in time, stopped, anything posted twice or sent without both yeses, and the median time from ready to yes. A page's days are "clean" (the two-clean-weeks test) when none of the failures happened. Options: `--days 14`, `--from 2026-12-15`, a page slug, `--json`. Claude can read the same through the connector's `publishing_report` tool (approver only).

**Switch a page over** (only when Nath says so): turn off its old scripts (`push`/`approve`, the Hermes `andar yes` job) so two systems never post the same thing, set `"publishing": "pinch"` on the brand in `config/brands.json`, run `npm run publish -- --dry-run` to see what it would send, then restart Pinch. Drafts the old scripts already made stay in Postiz as they are; delete them there if Pinch is going to send those posts instead.

## Data model

`db/migrations/001_init.sql`: Brand → Channel; Post → Version → Media; Post → channels per part; Decision (every swipe, plus import records); Publish job (Postiz post ids and status); Import run. `002_review.sql` adds undo tracking to decisions. `003_connector.sql` adds OAuth clients, connections and tokens for the Claude connector, and `decisions.via`. `005_health.sql` adds `app_status` (publisher heartbeat, sent alerts). `006_native_publishing.sql` adds each channel's engine, encrypted channel logins for Pinch's own engine, and job stages (`preparing`, `prepared`, `publishing`); Postiz's post id column becomes `remote_post_id`. `004_publishing.sql` lets a publish job be claimed before Postiz answers, remembers the version it sent, and adds `cancelled` and the live post's link.

## Develop

```bash
npm test          # parsers, importer, review, maker API and publisher (against a fake Postiz and a fake Graph API), with fixtures in tests/fixtures
npm run typecheck
npm run dev
```

## Phases

1. Foundation: data model, importer, Calendar.
2. Review stack: swipe to approve, reject, revise with a comment, undo; maker API `POST /api/posts`.
3. **Day-of confirm and publishing** (this): Today screen, Postiz publisher, status from Postiz. The 08:00 Telegram nudge is built and turns on with the Telegram settings. Andar switched over on December 14.
4. Nest move: Threads channel, a week side by side, then retire the old Nest pieces.
5. Polish: Health screen, token reminders, Reel sound. (The MCP server arrived early: see Connect Claude.)
