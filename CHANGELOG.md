# Changelog

What changed on the Mac mini, newest first. Each deploy gets a tag (`v0.N`) and moves the Unreleased list under it. Steps for deploying are in [docs/deploy.md](docs/deploy.md).

## Unreleased

- **Numbers** screen (inbox → Numbers): per page, the last 7 and 30 days (posted, didn't go out, not confirmed, stopped, posted twice, hours from ready to yes) and the two-clean-weeks count: clean posting days in a row, and what last broke it.
- The nightly backup also trims the LaunchAgents' logs in `data/` once one passes 5 MB (copy aside as `.1`, `.2`, `.3`, then empty in place; no restart needed). `import.log` had reached 53,000 lines.
- Importer: one warning per run when a caption file can't be read (it was one per post, every 15 minutes), and a red line on the inbox naming the brand and the fix (make the folder available offline in Dropbox).
- Speed: every screen shows a loading frame the moment it's tapped; tabs and the Review button react at once. Approve and Send back move to the next post straight away (the server catches up behind; a refused decision brings the card back with the reason). The next three posts' photos load ahead. Photos carry their file's tag in the URL, so the phone keeps them instead of asking the Mac again. The importer makes the small photo copies ahead of time. **Deploy note:** reinstall `com.paprika.pinch` (now `ProcessType Interactive`) and `com.paprika.pinch-import` (now `Background`) from `deploy/launchd/`.
- `npm run report`: a page still on the old pipeline shows only how many posts were planned. Pinch can't see whether those went out, so it no longer lists them as "not confirmed".

## 0db892b (December 14, 2026)

Deployed to the Mac mini (backup `data/pinch.db.bak-202612142058`, rollback target f360def). Migration 008 applied; nightly backup installed to a Dropbox folder outside the brand folders, first backup restored as a test (293 posts).

- Faster photos (PR 16). Dependabot: setup-node and checkout v7, Next 16.5.1 and other minor updates.
- Nightly database backup (`npm run backup`, LaunchAgent `com.paprika.pinch-backup`), a restore drill (`npm run backup -- verify`), and a red line on the inbox when the last backup is more than 36 hours old.
- Deploy, roll back and restore runbook (`docs/deploy.md`).
- Telegram: `npm run publish -- alert-test`; the importer reports a silent publisher; a morning nudge (08:00 to noon) when posts wait for today's confirm. All off until `PINCH_TELEGRAM_*` are set.
- Security headers on every page: no framing by other sites, no type sniffing, same-origin Referer. `cross-spawn` updated (advisory affects Windows only).
- Channels: **Disconnect** removes a page's login to Pinch's own engine. Meta's data-deletion and deauthorize callbacks (`/api/meta/data-deletion`, `/api/meta/deauthorize`) and a public status page (`/data-deletion`). Migration 008.
- `npm run report` and the connector's `publishing_report` tool: per page, posted, failed, confirmed but not out, not confirmed, stopped, posted twice, sent without both yeses, median hours to yes; "clean" for the two-clean-weeks test.
- Public `/api/health` (only `ok` and whether the publisher runs) and an uptime check outside the Mac mini: a Cloudflare Worker in `deploy/uptime/`, ready to deploy once the Telegram bot exists.
- Dependabot: weekly grouped npm updates, monthly GitHub Actions updates.

## 0ffa65f (December 14, 2026)

Deployed to the Mac mini; Andar switched to publishing through Pinch (via Postiz).

- Lean and safety fixes (#14): stricter gate, sends only on the post's own day, faster scripts (`dist/*.mjs`), migration 007.
- Pinch's own publishing engine for Facebook and Instagram (#9), migration 006, Channels screen.
- Design pass (#12), Paprika as a third page (#8), clients and open-source plans (#10, #13), roadmap and CI (#15).

## d861486 (November 30, 2026)

- Publishing through Postiz with the two-yes gate (#6), publisher health, inbox red line and optional Telegram alerts (#7).
- Quieter UI (#4), Claude connector (MCP and OAuth) at pinch.hellopaprika.com (#5).

## November 17, 2026

- Foundation: data model, read-only importer, Calendar (#1). Review stack, passcode sign-in, maker API (#2).
