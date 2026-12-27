#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:?Set PGHOST}"
: "${PGPORT:=5432}"
: "${PGUSER:?Set PGUSER}"
: "${PGPASSWORD:?Set PGPASSWORD (never pass passwords in URLs/CLI args)}"
: "${PGSSLMODE:=require}"
: "${ADMIN_DB:=postgres}"
: "${BACKUP_FILE:?Set BACKUP_FILE}"
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE}"

export PGHOST PGPORT PGUSER PGPASSWORD PGSSLMODE

VERIFY_DB="asl_farmlink_restore_verify_$(date -u +%s)"
TMP_SQL="$(mktemp)"
chmod 600 "${TMP_SQL}"
trap 'rm -f "${TMP_SQL}"; psql -d "${ADMIN_DB}" -c "DROP DATABASE IF EXISTS \"${VERIFY_DB}\";" >/dev/null 2>&1 || true' EXIT

# Decrypt backup (prefer age/gpg authenticated encryption for new backups)
if [[ "${BACKUP_FILE}" == *.gpg ]]; then
  gpg --batch --yes --passphrase-fd 0 -o "${TMP_SQL}" -d "${BACKUP_FILE}" <<< "${BACKUP_PASSPHRASE}"
else
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "${BACKUP_FILE}" -out "${TMP_SQL}" -pass env:BACKUP_PASSPHRASE
fi

psql -d "${ADMIN_DB}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${VERIFY_DB}\";"
psql -d "${VERIFY_DB}" -v ON_ERROR_STOP=1 -f "${TMP_SQL}"
psql -d "${VERIFY_DB}" -v ON_ERROR_STOP=1 -c "SELECT version_num FROM alembic_version;"
psql -d "${VERIFY_DB}" -v ON_ERROR_STOP=1 -c "SELECT count(*) AS users FROM users; SELECT count(*) AS orders FROM orders; SELECT count(*) AS purchase_orders FROM purchase_orders;"
echo "Backup restore verification succeeded against ${VERIFY_DB}."
