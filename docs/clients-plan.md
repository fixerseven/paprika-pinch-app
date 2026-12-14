# Pinch for clients: the plan

Pinch today is Nath's approval station for Andar and Nest Workspaces. This plan
turns it into a product other businesses and agencies can pay for, without
putting Nath's own brands at risk, and with as much as possible done before the
first client signs.

Status: plan only (December 2026). Nothing here is built yet.

## The short version

1. **Two homes, one codebase.** Andar and Nest stay on the Mac mini, exactly as
   today ("Pinch Home"). Clients live on a new cloud deployment ("Pinch Cloud")
   with its own database, its own Meta app and its own domain. The same code
   runs in both; a setting picks local folders + SQLite or cloud storage +
   Postgres. Nath's brand files never leave the Mac mini.
2. **Workspaces.** Every client is a workspace with its own people, brands,
   channels, posts and connector. Every row carries a `workspace_id`, and
   Postgres row-level security refuses any read across workspaces, even if the
   app has a bug.
3. **First clients post through Zernio.** Meta only lets an app post to other
   people's pages after App Review and Business Verification, which can take a
   month or more. Zernio already has that approval, covers 15+ platforms, and
   costs $3 to $6 per connected account. Clients can start on Zernio on day one,
   and Pinch's own Meta engine takes over Facebook and Instagram once our app
   is approved (cheaper per channel, and fully ours).
4. **Billing priced by connected channels**, $29 to $99 a month like Pozy.
   Stripe doesn't accept businesses registered in the Philippines, so the plan
   uses **Polar** (merchant of record, handles global sales tax) first, with
   **Paddle** as the fallback, and **PayMongo** only if peso prices are added
   later. Decided December 14, 2026; see `docs/open-source-plan.md`.
   The first few clients can simply be invoiced.
5. **The approval-first rules stay the product.** Nothing posts without the
   client's yes on the exact version plus the day-of confirm. That's what makes
   Pinch different from a scheduler, and it's what we sell.

## Phases

Phases 0 to 2 can all happen before any client signs. Phase 3 is the first
paying client. Times assume one builder (Claude threads) with Nath reviewing.

| Phase | What | Needs a client? | Rough time |
| --- | --- | --- | --- |
| 0 | Paperwork that takes weeks: Meta Business Verification, a second Meta app, billing accounts, domain | No | Start now; mostly waiting |
| 1 | Workspaces and people in the code, still on the Mac mini for Andar/Nest | No | 2 to 3 weeks |
| 2 | Pinch Cloud: Postgres, object storage, hosting, Zernio engine | No | 2 to 3 weeks |
| 3 | Onboarding, billing, first client (pilot, free or discounted) | Yes | 1 to 2 weeks |
| 4 | Meta App Review done: Facebook and Instagram move to Pinch's own engine for clients | No | When Meta approves |
| 5 | Grow: agency features, more platforms, inbox, analytics | Yes | Ongoing |

### Phase 0: start the slow paperwork now

These take weeks of waiting, so they go first. Each needs Nath, because they
are in Paprika's name.

- **Meta Business Verification** for Paprika in Meta Business Manager (legal
  name, address, registration documents such as DTI/SEC and a utility bill
  that match exactly). Reported to take 2 to 7 working days when papers match,
  longer when they don't. Required before App Review.
- **A second Meta app, "Pinch for clients"**, owned by Paprika's verified
  business. Andar and Nest keep the current development-mode app, so a review
  rejection or a restriction on the client app can never stop Nath's own
  posting.
- **Privacy policy, terms, data deletion page** at the cloud domain. Meta App
  Review, Polar and every OAuth platform ask for them.
- **Billing account:** apply to Polar (confirm at sign-up that it pays out to
  a Philippine-registered seller); Paddle if it doesn't. Both review the
  business first.
- **Domain:** `app.pinch...` or similar for the cloud, separate from
  `pinch.hellopaprika.com`, which stays the Mac mini.
- **Zernio account** (first 2 accounts free) to build and test against.

### Phase 1: workspaces in the code (Mac mini keeps running)

The biggest change, and it's safest to do it while Pinch has only one user.

**Data model** (new migration, never editing an applied one):

- `workspaces` (id, name, slug, plan, status, created_at).
- `users` (email, name, password hash or magic-link only) and
  `memberships` (user, workspace, role).
- Roles: **owner** (billing, people), **approver** (approve, confirm, stop),
  **maker** (submit posts, see sent-back notes), **viewer** (calendar only).
  Today's passcode becomes Nath's owner account in a "Paprika" workspace.
- `workspace_id` on brands, channels, posts and everything under them, and on
  OAuth clients and connections (so a Claude connection belongs to one
  workspace). Posts already reach their brand, but the id goes on every table
  so a single filter guards every query.
- `audit_log`: who did what, from where (app, Claude, maker API), per
  workspace.

**Brands move from `config/brands.json` into the database**, editable from a
Brands screen. The JSON file stays as the seed for Andar and Nest on the Mac
mini. Every existing brand rule (post id pattern, own folder, the
`post_channels_same_brand` trigger) stays, and a matching
`brands_same_workspace` rule is added one level up.

**Sign-in:** email + magic link (or password), with the 30-day session and
lockouts we already have. Invites by email with a role. Two-factor for owners
and approvers later.

**Every query takes a workspace.** One helper (`forWorkspace(ctx)`) builds
every query, and tests check that each API route and MCP tool refuses another
workspace's ids. This is the same idea as the brand pattern check, one level
up.

**Media without Dropbox.** Today files come from Nath's Dropbox folders. For
clients, makers upload files (or Claude submits them) into Pinch's own store.
A `MediaStore` interface has two versions: `LocalFolderStore` (today's brand
folders, read-only, Mac mini) and `ObjectStore` (Cloudflare R2, cloud). The
Dropbox queue importer stays a Mac mini feature.

### Phase 2: Pinch Cloud

**Hosting: Railway** (Nath already has the Railway connector here): one web
service for the app, one worker service for the publisher (today's
one-minute LaunchAgent becomes a cron or a loop), managed Postgres with daily
backups. Fly.io or a small VPS would also work; Railway is the least to run.
Cloudflare stays in front for DNS and the domain.

**Postgres.** better-sqlite3 is synchronous and everywhere in the code (about
120 prepared statements), so the move goes in two steps:

1. Put the SQL behind a small data layer with async calls, still on SQLite,
   and keep all tests green.
2. Add Postgres with the same migrations translated once into a new
   `db/migrations-pg` folder, plus row-level security policies on every table
   keyed on `workspace_id` (`SET app.workspace_id` per request).

The Mac mini can keep SQLite for good. Pinch Home and Pinch Cloud are separate
deployments, not one database, so Andar and Nest data never sits next to
client data.

**Zernio engine.** PR #9 already reserves `"provider": "zernio"` as a handoff
engine (like Postiz): hand the post over ahead of the slot only after both
yeses, follow its status by webhook, take it back on "Stop, don't post".
Each workspace gets its own Zernio profile so one client's accounts can never
be posted to from another's. Clients connect accounts through Zernio's hosted
connect flow from Pinch's Channels screen. Pinch keeps the same checks it does
today (right account by name, both yeses re-checked just before the handoff,
claim before call so nothing posts twice).

**Secrets:** one key per environment, page and Zernio tokens encrypted at rest
(as PR #9 already does), nothing in logs.

**Monitoring:** the inbox red line and Telegram alerts already exist; add
email alerts per workspace and an uptime check on the cloud domain.

### Phase 3: onboarding, billing, first client

**Onboarding, about ten minutes:**

1. Sign up (email), name the workspace, pick time zone.
2. Add a brand: name, colour, posting slots, and a short **brand brief**
   (voice, do's and don'ts, banned topics, things like "no faces of the
   owners"). The brief is what Claude reads before drafting, and the rules
   become card flags, like Andar's rule today.
3. Connect channels (Zernio connect, later Pinch's own Meta login).
4. Invite the team: makers and approvers.
5. Connect Claude: a one-click copy of the workspace's connector link.
6. Send a test post to Review, approve it, and see it on the Calendar.

**Billing, priced by connected channels** (a channel is one connected page or
account):

| Plan | Channels | Brands | People | Price |
| --- | --- | --- | --- | --- |
| Solo | up to 3 | 1 | 2 | $29/mo |
| Studio | up to 8 | 3 | 5 | $59/mo |
| Agency | up to 15 | unlimited | unlimited | $99/mo |
| Extra channel | each | | | $6/mo |

Prices confirmed by Nath on December 14, 2026. Annual is two months free. A
14-day trial with no card. Dollars only at launch; peso prices through PayMongo
can come later. Plans are enforced in one place (connecting a
channel past the plan asks to upgrade, nothing breaks for channels already
connected). A failed payment gives 7 days' grace, then pauses publishing (the
approval queue still works, nothing gets deleted).

**What a client costs us** (rough, per month):

| Item | Cost |
| --- | --- |
| Zernio, before our Meta app is approved | $6 per account for accounts 3 to 10, $3 each for 11 to 100, $1 past 100 (first 2 free, across our whole Zernio account) |
| Hosting (Railway Pro + Postgres + worker) | about $20 base + $10 to $40 usage, shared by all clients |
| Storage (Cloudflare R2) | first 10 GB free, then $0.015/GB |
| Email (sign-in links, alerts) | free tier, then about $20 |
| Payments | Polar 5% + $0.50 per charge, plus 1.5% on international cards (Paddle about the same as fallback) |

A Studio client with 6 channels on Zernio costs us about $20 to $36 in Zernio
fees plus a share of hosting, against $59. Once Facebook and Instagram move to
our own Meta engine (Phase 4), those channels cost us nothing per account, and
Zernio is kept only for TikTok, LinkedIn, YouTube, X and the rest.

**The pilot:** one friendly client (or Paprika's own client work) free for a
month in return for feedback, before charging anyone.

### Phase 4: Meta App Review

Submit once the cloud app has a real client-facing flow that a reviewer can
use end to end (Meta's reviewers must be able to test every permission they
are asked for):

- Permissions with Advanced Access: `pages_show_list`,
  `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`,
  `instagram_content_publish`, `business_management`.
- For each, a screen recording: connect a test page, create a post, approve,
  confirm, and the live post appearing. One plain sentence per permission
  ("We use pages_manage_posts to publish the post the page's owner approved").
- A test account for the reviewer, and the privacy and data-deletion pages.

Review is reported at about 20 days in 2026, and a first rejection is common;
plan for one round of fixes. Until approval, clients keep posting through
Zernio, so nothing waits on Meta. After approval, each client's Facebook and
Instagram channels can be switched to Pinch's engine one at a time, the same
way PR #9 switches Andar and Nest off Postiz.

Other platforms later follow the same pattern (TikTok, LinkedIn, YouTube each
have their own review), but only if a platform's volume makes Zernio's $1 to
$3 per account worth replacing. For most of them it won't be.

### Phase 5: grow

- Agency view: one approver across several client workspaces, with a client
  approval link (the client approves from their phone without an account).
- Inbox (comments and DMs) and post analytics, through Zernio.
- Caption engine per brand (see the existing caption-engine notes).
- White-label for agencies (their logo and domain) as an add-on.

## Claude connector per workspace

The MCP server already lives at `/mcp` with OAuth. For clients:

- One URL for everyone (`https://<cloud domain>/mcp`); signing in picks the
  person and the workspace, and the connection is tied to that workspace.
  People in several workspaces choose one at sign-in.
- Roles carry over: makers get every tool except `decide_post`; only
  approvers can approve; nothing in MCP schedules or publishes, because the
  day-of confirm stays in the app.
- **Curated tools first, then `search_tools` + `call_tool`.** Keep the small
  set Claude uses daily (`list_posts`, `review_queue`, `submit_post`,
  `decide_post`, `get_brand_brief`). Put the long tail (channels, analytics,
  plan, people) behind `search_tools` and `call_tool` so the tool list stays
  short as features grow.
- **Brand brief + inputs + outputs per brand:** `get_brand_brief` returns
  voice, rules, slots, channel limits (caption lengths, ratios) and examples
  of approved posts, so any Claude chat drafts in the right voice the first
  time.
- **Approval-first on every write:** each write tool takes `dryRun` (show what
  would happen), says `requiresApproval` in its description, and takes an
  `idempotencyKey` so a retried call never creates two posts.
- **Discovery:** `llms.txt` and a short agent skill ("how to use Pinch") at the
  cloud domain, so a client's own Claude finds and uses it without setup help.

## Keeping Nath's brands safe

- Andar and Nest stay on Pinch Home (Mac mini, SQLite, Dropbox folders,
  `pinch.hellopaprika.com`). Pinch Cloud never mounts or syncs those folders
  and has no copy of that database.
- Separate Meta apps: the dev-mode app for Andar/Nest, the reviewed app for
  clients.
- Separate Zernio profile per workspace; Andar and Nest don't use Zernio
  unless Nath decides so later.
- All the existing hard rules ship to the cloud unchanged: both yeses, claim
  before call, the brand id pattern, no cross-brand channels, now with no
  cross-workspace anything.
- If Nath ever wants Andar and Nest in the cloud too, that's a separate
  decision and a one-off move, not a side effect of this work.

## What's needed from Nath, and when

| When | What |
| --- | --- |
| Now | Start Meta Business Verification for Paprika; decide the cloud domain name |
| Now | Sign up for Polar (Paddle if Polar can't pay out to the Philippines); a Zernio account |
| Phase 1 review | Check the roles and the sign-in flow |
| Phase 2 | Approve the Railway spend (about $30 to $60 a month to start) |
| Phase 3 | Pick the pilot client (prices confirmed Dec 14) |
| Phase 4 | Be the app admin who submits App Review |

## Open questions

- Prices in dollars only, or a peso price list for Philippine clients?
- Should the first clients be agencies (many brands each) or single
  businesses? It changes whether the agency view comes in Phase 3 or 5.
- Product name and domain for the cloud: keep "Pinch"?

## Sources (checked December 2026)

- Zernio pricing: https://zernio.com/pricing ($6 / $3 / $1 per account, first
  2 free).
- Meta App Review for Instagram (Advanced Access required for apps serving
  other businesses):
  https://developers.facebook.com/documentation/instagram-platform/app-review
- Meta Access Verification (Tech Provider check, marked no longer required as
  of October 2026):
  https://developers.facebook.com/documentation/development/release/access-verification
- Review times in 2026: https://bundle.social/blog/meta-app-review-20-days
- Stripe not available for Philippine-registered businesses, local
  alternatives and fees: https://borderlesspinoy.com/guides/stripe-philippines/
- Paddle fees: https://anyway.sh/blog/best-merchant-of-record-for-saas
