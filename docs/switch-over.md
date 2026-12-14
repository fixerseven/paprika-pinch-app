# Switching a page to Pinch publishing

Roadmap B2 and B7. The steps used for Andar on December 14, 2026, written so Nest and Paprika can follow the same path. A page switches only when Nath says so, and never while Andar's two clean weeks are still running unless Nath decides otherwise. Run everything on the Mac mini, in `~/pinch`.

The one rule this protects: **two systems must never be able to post the same thing.** Turn the old path off before Pinch can send, and keep the way back written down.

## Where each page stands (December 14, 2026)

| Page | Publishing | Channels | Before it can switch |
| --- | --- | --- | --- |
| Andar | **Pinch** (via Postiz) since Dec 14 | Facebook, Instagram | Running its two clean weeks; needs posts queued (none after Dec 3) |
| Nest Workspaces | Old pipeline | Facebook, Instagram; Threads off (no Postiz id yet) | Andar's two clean weeks; Nath's go; find Nest's old jobs (below) |
| Paprika | Maker API and connector only, no old queue | Instagram, Facebook, LinkedIn, none with a Postiz id | Postiz ids for its channels, or the Meta engine (B5) for Facebook and Instagram |

## 1. Find every old piece that can post for the page

On the Mac mini:

```bash
crontab -l | grep -i <page>
launchctl list | grep -i <page>
ls ~/.hermes/skills/social-media/ | grep -i <page>
grep -ril "<page>" ~/.hermes/cron* 2>/dev/null | head
ls "<page folder>"/scripts 2>/dev/null           # push / approve scripts next to the queue
```

For Andar these were: the Hermes cron job "Andar queue to Postiz drafts" (id `86556042d23a`), the `andar-schedule` skill behind "andar yes", and the queue's push/approve scripts. Nest is expected to have the same three, under Nest names. Write the list down before changing anything.

## 2. Back up

```bash
STAMP=$(date +%Y%m%d%H%M)
sqlite3 data/pinch.db ".backup data/pinch.db.bak-$STAMP"
mkdir -p ~/pinch-<page>-switch-backup-$STAMP
cp -R ~/.hermes/skills/social-media/<page>-* ~/pinch-<page>-switch-backup-$STAMP/ 2>/dev/null
crontab -l > ~/pinch-<page>-switch-backup-$STAMP/crontab.txt
```

## 3. Check Pinch can post for the page, without posting

```bash
npm run publish -- check                 # every channel id matches the page's name in Postiz
npm run publish -- check --draft <page>  # a Postiz DRAFT per channel, found and deleted
```

Every channel must say `ok`. A channel that's off in config (`"active": false`, like Nest's Threads) is skipped; fix it later the same way, one channel at a time.

## 4. Turn the old path off

- Pause the Hermes cron job(s) for the page (don't delete them).
- Replace the page's "yes" skill with a short retired version that says "This page now posts through Pinch: open Pinch Review." Don't restart the Hermes gateway unless it's needed; other pages share it.
- Disable the push/approve scripts (rename them to `*.retired`, or remove their cron lines).
- Leave the Dropbox queue in place: Pinch's importer still reads it.

Drafts the old scripts already made stay in Postiz. If Pinch will send those posts instead, delete the old drafts in Postiz now, or they can go out twice once someone schedules them there.

## 5. Switch

1. Set `"publishing": "pinch"` on the brand in `config/brands.json`, commit it in a PR (as #17 did for Andar), and pull it on the Mac mini.
2. `npm run publish -- --dry-run` shows what the publisher would send. Expect nothing until a post is approved and confirmed today.
3. `launchctl kickstart -k gui/$(id -u)/com.paprika.pinch` so the app shows Confirm for that page.
4. Write `docs/<page>-switch-log.md` on the Mac mini: what was paused, where the backups are, and the switch-back steps below with the real ids.

## 6. Watch the first days

- The morning nudge and the inbox show what needs a confirm.
- `npm run report -- --days 1 <page>` each evening; the weekly read-out uses `--days 7`.
- Any red line on the inbox is a stop-and-look, not a retry.

## Switching back

1. Set `"publishing"` back to `"legacy"` (or remove it) and restart the app. Pinch stops sending at once; it only reads again.
2. Stop any confirmed post Pinch already handed to Postiz (Stop on the post's page), or delete it in Postiz.
3. Restore the skill from the backup, resume the Hermes cron job, re-enable the scripts.
4. Note it in the roadmap work log with the reason.
