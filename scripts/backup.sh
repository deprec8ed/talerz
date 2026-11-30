#!/usr/bin/env bash
# Consistent snapshot of the SQLite database (safe while the app is running).
# Usage: scripts/backup.sh [keep=30]
source "$(dirname "$0")/lib.sh"
keep="${1:-30}"
mkdir -p backups
stamp="$(date +%Y%m%d-%H%M%S)"
snapshot='const {DatabaseSync}=require("node:sqlite");new DatabaseSync(process.argv[1]).exec(`VACUUM INTO '"'"'${process.argv[2]}'"'"'`)'

if docker compose ps --status running talerz 2>/dev/null | grep -q talerz; then
  docker compose exec -T talerz node --disable-warning=ExperimentalWarning -e "$snapshot" /data/talerz.db "/data/backup-$stamp.db"
  mv "data/backup-$stamp.db" "backups/talerz-$stamp.db"
else
  need_node
  node --disable-warning=ExperimentalWarning -e "$snapshot" "${DB_FILE:-data/talerz.db}" "backups/talerz-$stamp.db"
fi
gzip "backups/talerz-$stamp.db"
info "Saved backups/talerz-$stamp.db.gz"

# Keep the newest $keep backups.
ls -1t backups/talerz-*.db.gz 2>/dev/null | tail -n +"$((keep + 1))" | xargs -r rm --
