#!/usr/bin/env bash
# Arrête la pile locale (les données sont conservées ; reset-db.sh les efface).
set -euo pipefail
# shellcheck source=./env.sh
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

for svc in gateway storage smtp postgrest auth; do
  if is_running "$svc"; then
    stop_service "$svc"
    ok "$svc arrêté"
  else
    rm -f "$(pid_file "$svc")"
  fi
done
if [[ -f "$PGDATA_DIR/PG_VERSION" ]] && as_pg "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" status >/dev/null 2>&1; then
  as_pg "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" -m fast -w stop >/dev/null
  ok "PostgreSQL arrêté"
fi
ok "pile locale arrêtée (données conservées dans $STACK_STATE)"
