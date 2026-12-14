# Deploy, roll back and restore

How a change gets from `main` to the Mac mini, and how to undo it. Pinch runs only on Paprika's Mac mini, from `~/pinch`, never on the Knight3090 PC. Nothing here posts anything: publishing still needs Nath's two yeses on each post.

## Before you start

- Deploy only from `main`, after CI is green on the merge.
- Another thread may have a branch checked out in `~/pinch` for testing. Look first (`git -C ~/pinch status`) and don't deploy over someone else's work in progress.
- `~/pinch/.env` and `config/brands.json` may carry local edits (for example Andar's `"publishing": "pinch"` before it was committed). `git stash` them and put them back, never discard them.
- The disk is tight. Check `df -h ~` has at least 2 GB free before `npm ci`.

## Deploy

```bash
cd ~/pinch
git fetch origin main
PREV=$(git rev-parse --short HEAD)                         # write this down: it's the rollback target
STAMP=$(date +%Y%m%d%H%M)
sqlite3 data/pinch.db ".backup data/pinch.db.bak-$STAMP"  # or: npm run backup (needs PINCH_BACKUP_DIR)
git merge --ff-only origin/main
npm ci && npm run build                                    # build also compiles dist/*.mjs for the LaunchAgents
npm run db:migrate                                         # prints the migrations it applied
launchctl kickstart -k gui/$(id -u)/com.paprika.pinch      # restart the server
npm run publish -- check                                   # every channel id still answers
```

If `deploy/launchd/` changed in this release, reinstall the changed plists (each file's header has the two commands), then `launchctl bootout` the old one first. The importer and publisher pick up the new `dist/` on their next run; they don't need a restart.

After it's up: open https://pinch.hellopaprika.com, sign in, check the inbox has no red line, and look at the last lines of `data/publish.log` and `data/import.log`.

Then tag the release from any clone: `git tag v0.N <sha> && git push origin v0.N`, and move the `Unreleased` section of `CHANGELOG.md` under that version in the next PR.

## Roll back

A rollback is the same steps pointed at the previous commit:

```bash
cd ~/pinch
git checkout $PREV            # the sha you wrote down, or the previous tag
npm ci && npm run build
launchctl kickstart -k gui/$(id -u)/com.paprika.pinch
```

Migrations only add things, so the older code runs on the newer database. If a migration itself went wrong, restore the backup taken before the deploy (below). Go back to `main` with `git checkout main` once the fix is merged.

## Nightly backup

`com.paprika.pinch-backup` runs `dist/backup.mjs` at 03:30. It copies the database while the app runs, checks the copy (`integrity_check`), gzips it to `PINCH_BACKUP_DIR` as `pinch-YYYY-MM-DD.db.gz` and keeps 30 days. If the last good copy is more than 36 hours old, the inbox shows a red line (and Telegram says so, when set up).

Set up once:

```bash
cd ~/pinch
mkdir -p "<a Dropbox folder outside Andar, Nest and Paprika>/pinch-backups"
echo 'PINCH_BACKUP_DIR="<that folder>"' >> .env
sed "s#__HOME__#$HOME#g" deploy/launchd/com.paprika.pinch-backup.plist > ~/Library/LaunchAgents/com.paprika.pinch-backup.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.paprika.pinch-backup.plist
launchctl kickstart gui/$(id -u)/com.paprika.pinch-backup && tail -2 data/backup.log
```

Never point it inside a brand folder: brands stay in their own folders, and the database holds all of them.

**Restore drill** (monthly, changes nothing): `npm run backup -- verify "<folder>/pinch-YYYY-MM-DD.db.gz"` unpacks the copy to a temp file and says how many posts it holds.

## Restore for real

Only when the live database is lost or broken. Stop everything that writes, swap the file, start again.

```bash
cd ~/pinch
for a in pinch pinch-import pinch-publish pinch-backup; do launchctl bootout gui/$(id -u)/com.paprika.$a; done
mv data/pinch.db data/pinch.db.broken-$(date +%Y%m%d%H%M); rm -f data/pinch.db-wal data/pinch.db-shm
gunzip -c "<folder>/pinch-YYYY-MM-DD.db.gz" > data/pinch.db
npm run db:migrate
for a in pinch pinch-import pinch-publish pinch-backup; do launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.paprika.$a.plist; done
```

Then run `npm run import` to bring back what the old queues hold, and tell Nath: any yes or confirm given since that backup is gone and needs giving again. The publisher won't resend a post Postiz already has, because it checks Postiz before sending, but look at Postiz for anything scheduled after the backup's time.
