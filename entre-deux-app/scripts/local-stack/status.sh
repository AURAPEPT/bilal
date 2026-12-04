#!/usr/bin/env bash
# État des services de la pile locale.
set -uo pipefail
# shellcheck source=./env.sh
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

if as_pg "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" status >/dev/null 2>&1; then ok "postgres  :$PG_PORT"; else warn "postgres  arrêté"; fi
for svc in "auth:$AUTH_PORT" "postgrest:$REST_PORT" "storage:$STORAGE_PORT" "smtp:$MAIL_HTTP_PORT" "gateway:$GATEWAY_PORT"; do
  name="${svc%%:*}"
  if is_running "$name" && port_open "${svc##*:}"; then ok "$(printf '%-9s :%s' "$name" "${svc##*:}")"; else warn "$name arrêté"; fi
done
