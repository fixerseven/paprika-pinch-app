# Pinch direction review and roadmap

December 10, 2026. Live copy: [Pinch direction review and roadmap](https://claude.ai/artifact/Bd6ACqZnPcsk6qLYziNgfG). A review of where Pinch stands, from three seats at once: CEO (are we building the right thing), project manager (in what order), and brand manager (does it look and sound like one product). It covers `main`, open PRs #8 to #14, and the project notes. Nothing was merged or deployed for this review.

## 1. Verdict

**The product direction is right. The order of work is not.**

What's right: Pinch does one thing other schedulers don't, which is "nothing posts without a human yes, twice." The two-yes gate, brand separation, the Claude connector and the plan for an own publishing engine all serve that promise. The design is calm and consistent. The safety work in #14 makes the gate stricter, not looser.

What's off: Pinch hasn't yet done its own job in production. The Postiz publisher was deployed on November 30 and passed its checks on all four channels, but **no page has been switched to Pinch publishing**. Every post still goes out through the old pipeline. Meanwhile three plans for selling Pinch to clients (#10, #11, #13) and a marketing site are waiting, and they disagree on pricing and billing. The Mac mini runs `d861486` from November 30, now seven PRs behind.

The fix is one rule: **prove Pinch on one of our own pages for two clean weeks before any client or Cloud build work starts.** Planning, sign-ups and long waits (Meta verification, domain, legal pages) can run in parallel, because they cost little and take weeks.

## 2. Scorecard

| Area | State | Score | The gap |
| --- | --- | --- | --- |
| Approval core (review, two yeses, brand walls) | Built, tested, live for review | 9 | None that blocks |
| Publishing | Postiz engine live but unused; Meta engine in #9 | 4 | No page switched over |
| Operations | Deployed by hand, no CI, one manual DB backup (Nov 30) | 3 | CI, release and deploy runbook, nightly backups, alerts |
| Security and legal | Repo is **public**, no licence, brand names and a private hostname in it | 2 | Make private now |
| Brand | Saffron palette "for now", placeholder logo, no written brand guide | 5 | Brand guide, final logo, name check |
| Business | Pricing and billing differ between #10, #11, #13; no legal pages, support or analytics | 3 | One price list, legal pages, support inbox |
| Process | 7 open PRs from 7 threads, each with its own plan | 5 | One roadmap of record, merge order, a limit on open work |

## 3. Roadmap

Owners: **Nath** is a decision, sign-up or anything that needs their login, money or "go". **Claude** is code, docs, prep and running steps after Nath's go. Rules from `CLAUDE.md` hold throughout: no page switches without Nath saying so, Mac mini only for Andar and Nest.

### Phase A: Secure and catch up (this week)

| # | Step | Owner | Depends on |
| --- | --- | --- | --- |
| A1 | Make `fixerseven/paprika-pinch-app` private (reversible; it exposes brand names and a hostname) | Nath (or OK Claude to do it) | |
| A2 | Add CI: GitHub Actions running `npm run typecheck`, `npm test`, and `website` checks on every PR | Claude | |
| A3 | Merge #14 (lean and safety fixes) | Nath | A2 nice to have |
| A4 | Merge #9 (native Meta engine; its branch already contains #14; nothing changes on merge) | Nath | A3 |
| A5 | Rebase #12 (design pass) on `main`; it overlaps #9 in three UI files. Then merge | Claude, then Nath | A4 |
| A6 | Rebase #8 (Paprika page); it overlaps #9 in seven files. Then merge | Claude, then Nath | A5 |
| A7 | Deploy `main` to the Mac mini: back up `data/pinch.db`, `npm ci && npm run build`, apply migrations 006 and 007, reinstall the three LaunchAgents from `deploy/launchd/`, add `PINCH_PAPRIKA_ROOT`, run `publish -- check` | Claude after Nath's go | A6 |
| A8 | Nightly off-machine copy of `pinch.db` (for example to Dropbox, outside the brand folders), kept 30 days | Claude | A7 |
| A9 | Turn on Telegram alerts: Nath makes a bot and gives the token and chat id to the Mac mini `.env` | Nath | A7 |
| A10 | Check what the app URL is: Tailscale `:8446` now points to another app, so the passcode-protected app is reached only through `pinch.hellopaprika.com` | Claude | |

### Phase B: Prove it on our own pages (weeks 1 to 3)

| # | Step | Owner | Depends on |
| --- | --- | --- | --- |
| B1 | Pick the first page to switch to Pinch publishing. Recommended: **Andar, through Postiz** (checks and the draft self-test already passed; no Meta app needed) | Nath | A7 |
| B2 | Write the switch-over runbook for that page: stop the old push and approve scripts and Hermes `andar yes`, set `"publishing": "pinch"`, dry run, restart, and how to switch back | Claude | B1 |
| B3 | Say "go" and switch the page | Nath, then Claude | B2 |
| B4 | Run two weeks. Exit when: zero duplicate or wrong posts, zero missed slots, every post had both yeses. Claude posts a short weekly read-out | Claude | B3 |
| B5 | Create a Business-type Meta app in dev mode, redirect `https://pinch.hellopaprika.com/api/meta/callback`, put `META_APP_ID` and `META_APP_SECRET` in the Mac mini `.env` | Nath | A4 |
| B6 | Connect pages on the Channels screen; move one Andar channel from `postiz` to `meta` after B4 passes | Claude after Nath's go | B4, B5 |
| B7 | Switch Nest, then Paprika (Paprika needs channel ids or the Meta engine first) | Nath decides, Claude runs | B4 |

### Phase C: Make it a product (weeks 3 to 8, building starts only after B4)

Long waits start now even though they belong here: C1, C3 and C4 take days to weeks of someone else's time.

| # | Step | Owner | Depends on |
| --- | --- | --- | --- |
| C1 | Start Meta Business Verification for Paprika (needed for App Review and a client-facing Meta app) | Nath | |
| C2 | Settle one price list and one billing stack; make #13 the doc of record and amend #10 and #11 to match. Merge #10 and #13 | Nath decides, Claude edits | |
| C3 | Name check for "Pinch" (PH IPOPHL and US USPTO search), then buy the domain (pinchhq.com was free on Dec 5, about $12 a year) and set up `hello@` email | Claude searches, Nath buys | |
| C4 | Billing sign-ups: confirm Polar pays out to the Philippines, then Polar (or Paddle); PayMongo only if peso pricing is wanted. Ask an accountant about BIR and VAT before the first charge | Nath | C2 |
| C5 | Legal pages: privacy policy, terms of service, data-deletion page (Meta App Review requires these), and a cookie note for the site | Claude drafts, Nath approves | C3 |
| C6 | Brand kit: written brand guide (voice, wordmark use, Saffron palette, words we use: "yes", "send back", "page"), commission or design the final logo, app icon set | Claude drafts the guide, Nath picks the logo | |
| C7 | Open-source decisions from #13 section 8 (licence, CLA, agency line, cleaned public repo) | Nath | B4 |
| C8 | Add the Cloud exception to `CLAUDE.md` (Railway for client workspaces only; Andar and Nest stay on the Mac mini) | Nath decides, Claude edits | C7 |
| C9 | Build Cloud: workspaces and roles, brands in the database, Zernio provider, billing | Claude | B4, C2, C8 |
| C10 | Website (#11): real prices, domain, legal links, privacy-friendly analytics (Cloudflare Web Analytics), waitlist form. Merge and deploy to Cloudflare Pages | Claude, Nath approves launch | C2, C3, C5 |
| C11 | Support: `hello@` inbox, a short help page (connect channels, approve, send back, stop a post), a public status line | Claude | C3 |

### Phase D: First clients (week 8 onward)

| # | Step | Owner |
| --- | --- | --- |
| D1 | Pick the first buyer type (agencies or single businesses) and three design partners from Nath's network; invoice by hand | Nath |
| D2 | Onboard them on Cloud through Zernio while Meta App Review runs | Claude, Nath on calls |
| D3 | Submit Meta App Review for the client app (test account, screencast, legal pages) | Claude prepares, Nath submits |
| D4 | Public launch: website live, open-source repo published, announce | Nath |

## 4. Missing items and processes

**Processes**

- **One roadmap of record.** This file. Every thread updates it when a PR merges or a decision is made, so the next thread doesn't have to rebuild the picture.
- **A limit on open work.** At most three open code PRs at a time, each stating what it must merge after. Plans stay docs-only until a decision moves them into this roadmap.
- **CI.** There is no `.github/workflows`. Tests and the typecheck only run when someone remembers.
- **Release and deploy.** No version tags, changelog or written deploy and rollback steps. Proposed: tag `v0.N` on each deploy, a `CHANGELOG.md`, and a `docs/deploy.md` runbook (backup, build, migrate, restart, check, roll back).
- **Backups.** One manual copy from November 30. Needs a nightly copy off the Mac mini and a tested restore.
- **Monitoring.** The heartbeat and inbox alert exist, but Telegram alerts aren't configured and nothing outside the Mac mini notices if it goes down. Add an uptime check on `pinch.hellopaprika.com`.
- **Dependency and secret hygiene.** Dependabot for npm, and GitHub secret scanning once the repo is private (or on the cleaned public one).

**Items**

- **Brand:** a written Pinch brand guide, the final logo (the wordmark is a placeholder by Nath's call), a name and trademark check, the domain and email.
- **Legal:** a licence (none today, so it is "all rights reserved" while public), privacy policy, terms, data-deletion page, CLA before outside contributions, trademark policy, tax advice.
- **Support:** an inbox, a help page, and a way for a client to reach a person.
- **Analytics:** website visits (cookie-free), and a few product numbers Nath can see in Pinch itself: posts approved, posts sent, failures, time from "ready" to "yes".
- **Success metrics.** For Phase B: two weeks with no wrong, double or missed posts. For Phase D: three paying design partners, and each one approving at least 80% of their posts in Pinch.

## 5. Decisions for Nath, ranked

1. **Make the repo private now?** Recommended: yes. It's reversible and stops brand names and a hostname being public without a licence.
2. **Which page switches to Pinch publishing first, and when?** Recommended: Andar through Postiz, the week #14 and #9 are deployed.
3. **Agree the rule "no client or Cloud build until one page runs two clean weeks"?** Recommended: yes. Sign-ups and paperwork still start now.
4. **Merge order** #14 → #9 → #12 → #8, then deploy. Docs #10 and #13 after decision 5; website #11 after domain and prices. Recommended: yes.
5. **One price list and billing stack.** Recommended: #13's set: Solo $29, Studio $59, Agency $99, extra channel $6, Polar first, Paddle fallback, PayMongo only for pesos.
6. **Buy the domain** after a quick name check. Recommended: pinchhq.com.

Blockers that are actions rather than decisions: create the Meta Business app (B5), start Meta Business Verification (C1), make the Telegram bot (A9), billing sign-ups (C4).

## 6. Decisions taken (December 14, 2026)

Nath answered "Do all of these without me" to the six decisions in section 5. They now stand:

1. **Repo private.** Agreed. GitHub settings can't be changed from Claude's cloud session, so Nath flips it (Settings, Danger Zone, Change visibility).
2. **First page: Andar, through Postiz**, switched once #14, #9, #12 and #8 are deployed.
3. **Two-clean-weeks rule.** No client or Cloud build work until Andar runs two weeks on Pinch publishing with no wrong, double or missed posts. Sign-ups and paperwork go ahead.
4. **Merge order** #15 (this file and CI), #14, #9, #12, #8, then deploy. #10 and #13 merge once they carry the one price list; #11 waits for the domain.
5. **One price list:** Solo $29 (3 channels), Studio $59 (8), Agency $99 (15), extra channel $6 a month. Billing: Polar first, Paddle fallback, PayMongo only if peso prices are added later. `docs/open-source-plan.md` is the doc of record for pricing and billing.
6. **Domain:** pinchhq.com (available, $12.28 the first year at Namecheap on Dec 14). Nath pays.

**Name check (Dec 14).** No "Pinch" mark is on file in the Philippines (WIPO Global Brand Database, office PH). In software classes elsewhere, the bare word is crowded: in the US, Pinch Med holds PINCH for booking software (classes 9, 42); in the EU and UK, KPN (35, 38, 42) and Emote IVS (9, 35, 38, 42) hold PINCH. Using "Pinch" as a product name in the Philippines looks clear. Registering the bare word abroad would likely be refused, so file a compound or logo mark (for example "Pinch HQ" with the wordmark) at IPOPHL first, after a trademark lawyer's clearance. This is a database screen, not legal advice.

**Status at the end of December 14.** Done: #15, #14, #9, #12, #8, #10 and #13 merged; CI runs typecheck, tests and the website check on every PR; Mac mini deployed at `0ffa65f` (backup `data/pinch.db.bak-202612141956`, migrations 006 and 007); Andar switched to Pinch publishing through Postiz (Hermes "Andar queue to Postiz drafts" job paused, `andar-schedule` skill retired to point at Pinch Review; switch-back steps in `~/pinch/docs/andar-switch-log.md` on the Mac mini). Andar has no posts queued yet, so the two clean weeks start with the first Andar post approved and confirmed in Pinch. Website #11 carries the price list and waits for the domain. Still with Nath: repo private, domain purchase, Meta app and Business Verification, Telegram bot, Polar sign-up, free disk space on the Mac mini.

## 7. Work log (project manager)

Kept by the project-manager thread from December 14, 2026. One line per PR or check; newest last.

- **Dec 14, Andar health.** Pinch shows no Andar posts in any slot from Dec 8 to Dec 28, and six old Andar posts (Nov 26 to Dec 3) still sit in Review as missed. The two clean weeks can't start until Andar has posts queued again: that needs content, not code. Nest (still on the old pipeline) has posts ready through Jan 3.
- **A8 nightly backup, deploy runbook, changelog, Dependabot.** Code and docs merged; installing the backup LaunchAgent on the Mac mini needs `PINCH_BACKUP_DIR` (a Dropbox folder outside the brand folders) and is done at the next deploy (`docs/deploy.md`).
- **A9 Telegram, ready for the token.** `npm run publish -- alert-test`, a watchdog in the importer for a silent publisher, and the 08:00 morning nudge. Turns on when Nath puts the bot token and chat id in the Mac mini `.env` (steps in the README).
- **Hardening.** Security headers (no framing of the approval screens by other sites, nosniff, same-origin Referer, no `X-Powered-By`); `npm audit` clean. Publisher gate reviewed: the two-yes checks, own-day rule and never-twice claims are covered by 50+ tests in `publish.test.ts` and `meta.test.ts`; no new gaps found.
- **C5 legal page drafts.** `docs/legal/`: privacy policy, terms of service, data-deletion page, with the placeholders (operator name, address) listed. Waiting on Nath's wording check and a Philippine lawyer before they go on the website.
- **Dependabot.** Its first PRs: actions/checkout and setup-node bumps (#20, #21) and the minor/patch group with Next 16.5.1 (#22) are green; #22 also builds and passes tests locally. Merged with Nath's OK on Dec 14 (#21 redone as #31 after a conflict). TypeScript 7 (#23) closed; majors are ignored from now on.
- **Meta data deletion and Disconnect.** What Meta App Review and the data-deletion page need on the app side: signed callbacks that delete the right logins, a status page with a confirmation code, and a Disconnect button on Channels. Migration 008. When Nath makes the Meta app (B5), the two callback URLs go in its settings (`docs/publishing-engine.md`).
- **C6 brand guide and C11 help page, drafts.** `docs/brand-guide.md` (promise, name, wordmark and icon rules, Saffron tokens, voice, the words we use, UI rules that are part of the brand, a brief for the final logo) and `docs/help.md` (approve, confirm, stop, try again, channels, makers, Claude). The final logo and the help page going live wait on Nath and the domain.
- **B4 weekly read-out, tooling.** `npm run report` and the connector's `publishing_report` tool give the two-clean-weeks verdict per page, so the weekly read-out can come straight from Pinch (and from a Claude chat, once deployed) instead of being pieced together.
- **Uptime check outside the Mac mini.** Public `/api/health` (no post data) and a Cloudflare Worker (`deploy/uptime/`, 5-minute cron, one Telegram message per outage). Deploys in a few commands once the Telegram bot token exists.
- **B2 and B7 switch-over runbook.** `docs/switch-over.md`: the Andar switch written as steps for Nest and Paprika (find old jobs, back up, check, turn old path off, switch, watch, switch back) and where each page stands.
- **Deployed main (0db892b) to the Mac mini, Dec 14.** PR 16 photo fix, migrations through 008, health 200, publisher check ok on Andar and Nest Facebook and Instagram, nightly backup running (first backup restored as a test). Rollback target f360def. The importer warns that Andar A01's caption file couldn't be read; Pinch kept the earlier version.
- **Report fix.** The first real 7-day report listed all 32 Nest posts as "not confirmed" because Nest still posts through the old pipeline. Old-pipeline pages now show only the planned count and are never marked clean.
- **Dec 31, while the Mac mini was unreachable.** #35 (one caption warning per run, inbox red line), #36 (nightly backup trims `data/*.log` over 5 MB; `import.log` had reached 53,000 lines) and the **Numbers** screen (section 4 "Analytics": posts sent, failures, time to yes, and the two-clean-weeks count in the app). None deployed yet: the Mac mini still runs 0db892b and the speed deploy (#33) waits for Nath's yes.

