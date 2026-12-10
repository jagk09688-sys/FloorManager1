#!/bin/sh
# Daily backup for the Docker setup (docker-compose.yml, service "backup").
# Once a day at BACKUP_HOUR (local time, TZ) it writes to /backups:
#   db-YYYY-MM-DD.dump        the database (restore with pg_restore, see docs/cloud-hosting.md)
#   uploads-YYYY-MM-DD.tar.gz  uploaded floor plans, photos and documents
# and deletes backups older than BACKUP_KEEP_DAYS.
# /backups is the "backups" folder next to docker-compose.yml on the server.

BACKUP_HOUR="${BACKUP_HOUR:-2}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"

backup() {
  day=$(date +%F)
  echo "$(date '+%F %T') backup starting"
  if pg_dump -Fc -f "/backups/db-$day.dump.part" && mv "/backups/db-$day.dump.part" "/backups/db-$day.dump"; then
    echo "  database: /backups/db-$day.dump"
  else
    echo "  DATABASE BACKUP FAILED"; rm -f "/backups/db-$day.dump.part"
  fi
  if tar czf "/backups/uploads-$day.tar.gz" -C /uploads .; then
    echo "  uploads:  /backups/uploads-$day.tar.gz"
  else
    echo "  UPLOADS BACKUP FAILED"
  fi
  find /backups -maxdepth 1 \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
}

# Wait for the database, then take a first backup straight away
until pg_isready -q; do sleep 5; done
[ -f "/backups/db-$(date +%F).dump" ] || backup

# Then check every 10 minutes; back up once a day at BACKUP_HOUR
while true; do
  sleep 600
  if [ "$(expr "$(date +%H)" + 0)" -eq "$BACKUP_HOUR" ] && [ ! -f "/backups/db-$(date +%F).dump" ]; then
    backup
  fi
done
