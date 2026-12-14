# Pinch's own publishing engine

Pinch posts to Facebook Pages and Instagram itself, through Meta's Graph API with
Pinch's own Meta app. Postiz stays as the fallback until the native engine has
proven itself, and Zernio can be added later as a third engine for more
platforms. Every channel picks its engine in `config/brands.json`.

Nothing changes until a channel is switched: today every channel is still
`"provider": "postiz"` and every page is still on the old pipeline.

## Why our own engine

We studied Postiz (gitroomhq/postiz-app) and TryPost (trypostit/trypost), their
issue trackers and user reviews, and designed around what goes wrong for people.

| What people run into | Where | What Pinch does |
| --- | --- | --- |
| Scheduled posts fail silently; Instagram posts sit in QUEUE and never go out | Postiz [#1724](https://github.com/gitroomhq/postiz-app/issues/1724), #1338, #818; [reviews](https://postplanify.com/postiz-reviews) | Every job has a state Pinch owns. A confirmed post that isn't out 10 minutes after its slot is a red line on the inbox and a Telegram alert. Status comes from the network itself (the live link), not from a queue. |
| The same post published 12 to 14 times: a step after a successful post failed, and the job runner retried the whole thing | Postiz [#1321](https://github.com/gitroomhq/postiz-app/issues/1321) | Each job is claimed before any call, and its stage (`preparing` → `prepared` → `publishing`) is written down before the call that makes it public. Pinch never repeats a publish on its own. Anything after the post goes out (fetching the link) can't fail the job. |
| No way to tell if a stuck post went out, so retrying risks a duplicate | Postiz #1724 | An unanswered publish is settled by asking the network: Instagram's container status (`PUBLISHED` or not), Facebook's video status, or the page's posts since the claim with the same words. Only a definite "not posted" can be tried again, with one tap. |
| Channels look connected but every post fails (token expired, page not selected) | Postiz [PR #2460](https://github.com/gitroomhq/postiz-app/pull/2460) | Every half hour Pinch checks each channel with its own token: still valid, still the same page by name, Instagram's daily quota not used up. A problem shows on the inbox and in Telegram while there's time to fix it, not at the slot. |
| Vague errors ("Unknown error", the network's English labelled as ours) | Postiz PR #2460, TryPost #418 #391 | Meta's error codes are turned into plain words with what to do ("The login for this page expired; reconnect it on Pinch's Channels screen"). |
| Media problems found only at posting time: wrong format, aspect ratio, size | Buffer's [Instagram error list](https://support.buffer.com/articles/instagram-error-library-P7TDLmDSKm), TryPost #410 | Checks run before anything is sent, from the morning of: Instagram feed images between 4:5 and 1.91:1, carousels up to 20, 2,200-character captions, 30 hashtags, Facebook photos up to 10 MB. Images are converted to JPEG for Instagram automatically (Instagram takes JPEG only). |
| Heavy self-hosting (Docker, Postgres, Redis, Temporal) | Postiz reviews | One Next.js app and one SQLite file, plus the one-minute LaunchAgent that already runs. |
| Postiz can't post Facebook stories | our own queue ("Facebook story is manual") | Pinch posts Facebook photo and video stories through the Pages API. |

Both projects are AGPL-3.0. Pinch copies no code from either: the engine is
written from Meta's own documentation, so Pinch's licence doesn't change.

## How a post goes out

The two yeses are unchanged: Nath approves the exact version, then confirms it
on the day. Then, for channels on Pinch's own engine:

1. **Prepare, 30 minutes before the slot.** Nothing is public yet. Facebook:
   photos are uploaded unpublished; videos are uploaded for a Reel or story.
   Instagram: Pinch puts a JPEG copy in its outbox and makes the media
   container(s), which Instagram fetches from a signed link that expires in 6
   hours (`PINCH_PUBLIC_URL/api/outbox/…`). A slow video carries on next run.
2. **Publish, at the slot.** Both yeses are checked again from the database,
   and the channel is checked against Meta (right page, login good). The stage
   is written down, then the one call that makes it public is made.
3. **Settle.** The live link is saved. If the call never answered, Pinch asks
   the network on the next run (see above).

If another channel of the same post failed before anything went out, the
prepared ones wait for "Try again" instead of half-posting. "Stop, don't post"
or a new version before the slot drops the prepared jobs; nothing was public.

What goes where:

| Part | Facebook Page | Instagram |
| --- | --- | --- |
| Feed, one photo | `/photos` | image container |
| Feed, several photos | unpublished photos, then `/feed` with `attached_media` | carousel (up to 20) |
| Feed, one video | Reel (`/video_reels`) | Reel, shared to the feed |
| Story | `/photo_stories` or `/video_stories` | `STORIES` container |
| Reel | `/video_reels` | `REELS` container |

## Engines (providers)

`src/lib/providers/types.ts` defines two kinds:

- **Direct** (Meta, Pinch's own): Pinch drives `prepare`, `publish`, `resolve`.
- **Handoff** (Postiz now, Zernio later): the post is handed over ahead of time,
  the provider posts it, and Pinch follows its status and can take it back.

A channel set to an engine that this machine doesn't have set up is refused,
never sent another way. Zernio (`zernio.com/openapi.json`) will be a handoff
engine like Postiz: hand the post over ahead of time, follow its status, take
it back if Nath stops it. Its inbox and ads features are separate from
publishing and aren't part of this engine.

## Setting up (one time, on the Mac mini)

This needs Nath, because the Meta app belongs to Nath's Facebook account.

1. At developers.facebook.com, create an app of type **Business** for Pinch.
   Add **Facebook Login for Business** and the **Instagram** API with Facebook
   Login. Nath stays an admin of the app.
2. Facebook Login settings → Valid OAuth Redirect URIs:
   `https://pinch.hellopaprika.com/api/meta/callback`. (If the app asks for a
   Login configuration, make one with the permissions below and put its id in
   `META_LOGIN_CONFIG_ID`.) Permissions: `pages_show_list`,
   `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`,
   `instagram_content_publish`, `business_management`.
3. Settings → Basic: put the App ID and App Secret in `~/pinch/.env` as
   `META_APP_ID` and `META_APP_SECRET`, then restart Pinch.
   On the same screen, **Data deletion → Data deletion callback URL**:
   `https://pinch.hellopaprika.com/api/meta/data-deletion`, and in Facebook
   Login settings, **Deauthorize callback URL**:
   `https://pinch.hellopaprika.com/api/meta/deauthorize`. When someone removes
   the app from their Facebook account, Pinch deletes the logins they connected
   (it remembers which Facebook user connected each channel) and answers Meta
   with a status page (`/data-deletion?code=…`). A login can also be removed by
   hand: Inbox → Channels → **Disconnect** (refused while a post is on its way
   out on that channel).
4. The app can stay in **Development mode**. Meta gives Standard Access to
   people with a role on the app, which covers Nath's own pages, so no App
   Review or business verification is needed for Andar and Nest.
5. In Pinch: Inbox → Channels → **Connect Facebook and Instagram**. Allow the
   Andar and Nest Workspaces pages and their Instagram accounts. Pinch matches
   them to the channels by name (or by `metaId` on a channel) and shows what it
   connected and what it left out. An Instagram account linked to another
   brand's page, or a name that matches two pages, is refused.
   Without the browser: `npm run meta -- connect` and paste a token (for example
   a Business Manager system-user token); Pinch keeps only the Page tokens.
6. Check, without posting anything:
   ```bash
   npm run publish -- check            # every channel, on whichever engine it uses
   npm run publish -- check --draft    # also: an unpublished Facebook photo (uploaded, deleted) and an
                                       # Instagram container (made from the outbox link, never published)
   npm run meta -- status
   ```
   The Instagram round-trip proves Instagram can fetch files from
   pinch.hellopaprika.com through the Cloudflare Tunnel. If it fails, check that
   Cloudflare isn't challenging Meta's fetcher (Bot Fight Mode).

## Switching a channel to Pinch's engine (only when Nath says so)

1. Make sure the page already posts through Pinch (`"publishing": "pinch"`; see
   the README's switch-over steps) or switch both at once.
2. Set `"provider": "meta"` on the channel in `config/brands.json`.
3. In Postiz, make sure nothing for that channel is still scheduled from Pinch
   (`npm run publish -- --dry-run` lists what it would do).
4. Restart Pinch. `npm run publish -- check` should say ok for the channel.

To go back, set `"provider": "postiz"` again. Facebook and Instagram can be on
different engines for the same page while the native engine proves itself.

## Security

- Page tokens are stored encrypted (AES-256-GCM, key from `PINCH_SECRET` or
  `PINCH_TOKEN_KEY`), never logged, and sent with `appsecret_proof`.
- One Meta account can be connected to one channel only (database constraint),
  and every publish checks the page's name against the channel.
- The outbox only serves copies Pinch made for a post, by a random name, with a
  signed link that expires; copies are deleted after two days. Nothing else in
  the brand folders is ever public.
- Sign-in to Facebook is started and finished by the signed-in approver, with a
  signed, ten-minute state tied to the browser.

## Limits to know

- Instagram: 100 posts a day from apps (checked); containers expire after 24 hours.
- Facebook: 30 Reels a day per page from apps.
- A Facebook photo or video that was used in a post can't be reused for a story.
- Videos aren't re-encoded. Instagram and Facebook want MP4 (H.264, AAC), 9:16
  for Reels and stories, 3 to 90 seconds (60 for a Facebook story).
- Threads isn't on the native engine yet; it stays off.
