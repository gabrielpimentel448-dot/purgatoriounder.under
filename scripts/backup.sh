#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="/opt/purgatoriounder/backups"
DATE=$(date +"%Y-%m-%d_%H-%M")
mkdir -p "$BACKUP_DIR"

docker exec purgatorio_postgres pg_dump -U purgatorio purgatorio_under | gzip > "$BACKUP_DIR/db_$DATE.sql.gz"
tar -czf "$BACKUP_DIR/uploads_$DATE.tar.gz" -C /opt/purgatoriounder uploads
find "$BACKUP_DIR" -type f -mtime +14 -delete
echo "[BACKUP OK] $DATE"
