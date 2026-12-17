#!/usr/bin/env bash
# =============================================================================
# Démarre la pile locale « compatible Supabase » SANS Docker :
#
#   PostgreSQL 16 (:54322) ─ Auth/GoTrue (:9999) ─ PostgREST (:3001)
#   Storage (émulateur Node, :54326) ─ puits SMTP (:54325, API HTTP :54324)
#   Passerelle API (:54321) = NEXT_PUBLIC_SUPABASE_URL
#
# Premier démarrage : initdb, init-supabase.sql (rôles/schémas Supabase),
# migrations Auth, puis supabase/migrations/*.sql (rôle `postgres`, une
# transaction par fichier, comme `supabase db push`). Démarrages suivants :
# données conservées, seules les nouvelles migrations sont appliquées (une
# migration déjà appliquée puis modifiée ⇒ avertissement : `npm run stack:reset`).
#
# Prérequis : scripts/local-stack/install.sh (binaires auth et postgrest).
# Arrêt : scripts/local-stack/down.sh — Remise à zéro : reset-db.sh
# =============================================================================
set -euo pipefail
# shellcheck source=./env.sh
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

[[ -x "$PG_BIN/initdb" ]] || die "PostgreSQL introuvable dans $PG_BIN (apt-get install postgresql-16 ou PG_BIN=…)"
[[ -x "$AUTH_BIN" && -d "$AUTH_MIGRATIONS_DIR" ]] || die "Auth absent : lance d'abord scripts/local-stack/install.sh auth"
[[ -x "$POSTGREST_BIN" ]] || die "PostgREST absent : lance d'abord scripts/local-stack/install.sh postgrest"
[[ -n "$NODE_BIN" ]] || die "node introuvable"
if [[ "$(id -u)" == "0" ]]; then
  id "$PG_SYSTEM_USER" >/dev/null 2>&1 || die "utilisateur système « $PG_SYSTEM_USER » absent (PG_SYSTEM_USER=…)"
fi

mkdir -p "$STACK_STATE" "$LOG_DIR" "$RUN_DIR" "$PG_SOCKET_DIR" "$STORAGE_DIR" "$MAIL_DIR"
chmod 755 "$STACK_STATE"
if [[ "$(id -u)" == "0" ]]; then
  chown "$PG_SYSTEM_USER" "$PG_SOCKET_DIR" "$LOG_DIR"
fi

# -----------------------------------------------------------------------------
# 1. PostgreSQL
# -----------------------------------------------------------------------------
FRESH=0
if [[ ! -f "$PGDATA_DIR/PG_VERSION" ]]; then
  FRESH=1
  log "PostgreSQL : initdb ($PGDATA_DIR, super-utilisateur supabase_admin)…"
  mkdir -p "$PGDATA_DIR"
  [[ "$(id -u)" == "0" ]] && chown "$PG_SYSTEM_USER" "$PGDATA_DIR"
  chmod 700 "$PGDATA_DIR"
  as_pg "$PG_BIN/initdb" -D "$PGDATA_DIR" -U supabase_admin -A trust -E UTF8 --no-locale >"$LOG_DIR/initdb.log" 2>&1 \
    || { cat "$LOG_DIR/initdb.log" >&2; die "initdb a échoué"; }
fi

if as_pg "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" status >/dev/null 2>&1; then
  ok "PostgreSQL déjà démarré"
else
  port_open "$PG_PORT" && die "le port $PG_PORT est déjà occupé par un autre processus"
  as_pg "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" -l "$LOG_DIR/postgres.log" -w -t 60 \
    -o "-p $PG_PORT -c listen_addresses=127.0.0.1 -k $PG_SOCKET_DIR -c wal_level=logical -c max_connections=200 -c timezone=UTC" \
    start >/dev/null || { tail -n 30 "$LOG_DIR/postgres.log" >&2; die "PostgreSQL n'a pas démarré"; }
  ok "PostgreSQL $("$PG_BIN/postgres" --version | awk '{print $3}') sur 127.0.0.1:$PG_PORT"
fi

if [[ "$FRESH" == "1" ]]; then
  log "Initialisation Supabase (rôles, schémas auth/storage/extensions, privilèges par défaut)…"
  psql_as supabase_admin -f "$LOCAL_STACK_DIR/init-supabase.sql" >"$LOG_DIR/init-supabase.log" 2>&1 \
    || { cat "$LOG_DIR/init-supabase.log" >&2; die "init-supabase.sql a échoué"; }
fi

# -----------------------------------------------------------------------------
# 2. Clés API et .env.e2e
# -----------------------------------------------------------------------------
"$NODE_BIN" "$LOCAL_STACK_DIR/keys.mjs" --secret "$JWT_SECRET" --api-url "$API_URL" --site-url "$SITE_URL" --smtp-port "$SMTP_PORT" \
  --keys-file "$KEYS_FILE" --app-env-file "$APP_ENV_FILE" >/dev/null
# shellcheck disable=SC1090
source "$KEYS_FILE"

# -----------------------------------------------------------------------------
# 3. Auth (GoTrue) : configuration
# -----------------------------------------------------------------------------
VERIFY_URL="$API_URL/auth/v1/verify"
AUTH_ENV=(
  "API_EXTERNAL_URL=$API_URL/auth/v1"
  "GOTRUE_API_HOST=127.0.0.1"
  "PORT=$AUTH_PORT"
  "GOTRUE_DB_DRIVER=postgres"
  "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin@127.0.0.1:$PG_PORT/postgres?sslmode=disable"
  "GOTRUE_DB_MIGRATIONS_PATH=$AUTH_MIGRATIONS_DIR"
  "GOTRUE_DB_NAMESPACE=auth"
  "GOTRUE_SITE_URL=$SITE_URL"
  "GOTRUE_URI_ALLOW_LIST=$SITE_URL/**,http://127.0.0.1:3000/**"
  "GOTRUE_DISABLE_SIGNUP=false"
  "GOTRUE_JWT_SECRET=$JWT_SECRET"
  "GOTRUE_JWT_EXP=3600"
  "GOTRUE_JWT_AUD=authenticated"
  "GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated"
  "GOTRUE_JWT_ADMIN_ROLES=service_role"
  "GOTRUE_JWT_ISSUER=$API_URL/auth/v1"
  "GOTRUE_EXTERNAL_EMAIL_ENABLED=true"
  "GOTRUE_EXTERNAL_PHONE_ENABLED=false"
  "GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=false"
  "GOTRUE_EXTERNAL_GOOGLE_ENABLED=false"
  "GOTRUE_EXTERNAL_APPLE_ENABLED=false"
  "GOTRUE_MAILER_AUTOCONFIRM=true"
  "GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=true"
  "GOTRUE_MAILER_OTP_EXP=3600"
  "GOTRUE_MAILER_OTP_LENGTH=6"
  "GOTRUE_MAILER_URLPATHS_INVITE=$VERIFY_URL"
  "GOTRUE_MAILER_URLPATHS_CONFIRMATION=$VERIFY_URL"
  "GOTRUE_MAILER_URLPATHS_RECOVERY=$VERIFY_URL"
  "GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE=$VERIFY_URL"
  # Gabarits français avec le code à 6 chiffres ({{ .Token }}) ET le lien : connexion par code
  # de l'appli iPhone (signInWithOtp + verifyOtp) et par lien du site. Servis par le puits SMTP
  # (scripts/local-stack/templates), lus par GoTrue au premier envoi (repli : gabarit anglais
  # par défaut, sans code, si le puits ne répond pas).
  "GOTRUE_MAILER_TEMPLATES_MAGIC_LINK=http://127.0.0.1:$MAIL_HTTP_PORT/templates/magic_link.html"
  "GOTRUE_MAILER_TEMPLATES_CONFIRMATION=http://127.0.0.1:$MAIL_HTTP_PORT/templates/confirmation.html"
  "GOTRUE_MAILER_SUBJECTS_MAGIC_LINK=Ton code de connexion Entre-Deux"
  "GOTRUE_MAILER_SUBJECTS_CONFIRMATION=Confirme ton adresse e-mail Entre-Deux"
  "GOTRUE_SMTP_HOST=127.0.0.1"
  "GOTRUE_SMTP_PORT=$SMTP_PORT"
  "GOTRUE_SMTP_USER="
  "GOTRUE_SMTP_PASS="
  "GOTRUE_SMTP_ADMIN_EMAIL=admin@entre-deux.local"
  "GOTRUE_SMTP_SENDER_NAME=Entre-Deux (local)"
  "GOTRUE_SMTP_MAX_FREQUENCY=1s"
  "GOTRUE_RATE_LIMIT_EMAIL_SENT=360000"
  "GOTRUE_RATE_LIMIT_OTP=360000"
  "GOTRUE_RATE_LIMIT_VERIFY=360000"
  "GOTRUE_RATE_LIMIT_TOKEN_REFRESH=360000"
  "GOTRUE_RATE_LIMIT_SSO=360000"
  "GOTRUE_RATE_LIMIT_ANONYMOUS_USERS=360000"
  "GOTRUE_RATE_LIMIT_SMS_SENT=360000"
  "GOTRUE_SECURITY_REFRESH_TOKEN_ROTATION_ENABLED=true"
  "GOTRUE_SECURITY_REFRESH_TOKEN_REUSE_INTERVAL=10"
  "GOTRUE_LOG_LEVEL=info"
)

if ! is_running auth; then
  log "Auth : migrations du schéma auth…"
  env "${AUTH_ENV[@]}" "$AUTH_BIN" migrate >"$LOG_DIR/auth-migrate.log" 2>&1 \
    || { tail -n 40 "$LOG_DIR/auth-migrate.log" >&2; die "migrations Auth en échec (voir $LOG_DIR/auth-migrate.log)"; }
fi

# -----------------------------------------------------------------------------
# 4. Migrations de l'application (rôle postgres, non super-utilisateur)
# -----------------------------------------------------------------------------
CHECKSUMS="$STACK_STATE/migrations.sha256"
touch "$CHECKSUMS"
applied="$(psql_as postgres -At -c 'select version from supabase_migrations.schema_migrations order by 1')"
n_new=0
for f in "$APP_ROOT"/supabase/migrations/*.sql; do
  [[ -e "$f" ]] || continue
  base="$(basename "$f" .sql)"
  version="${base%%_*}"
  name="${base#*_}"
  sum="$(sha256sum "$f" | awk '{print $1}')"
  if grep -qx "$version" <<<"$applied"; then
    old="$(awk -v v="$version" '$1 == v {print $2}' "$CHECKSUMS")"
    if [[ -n "$old" && "$old" != "$sum" ]]; then
      warn "migration $base modifiée depuis son application : lance « npm run stack:reset » pour repartir de zéro"
    fi
    continue
  fi
  log "migration $base"
  if ! psql_as postgres --single-transaction -f "$f" >>"$LOG_DIR/migrations.log" 2>&1; then
    tail -n 20 "$LOG_DIR/migrations.log" >&2
    die "la migration $base a échoué (exécutée en tant que « postgres », comme sur Supabase)"
  fi
  psql_as postgres -c "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '$name')"
  grep -v "^$version " "$CHECKSUMS" >"$CHECKSUMS.tmp" || true
  echo "$version $sum" >>"$CHECKSUMS.tmp"
  mv "$CHECKSUMS.tmp" "$CHECKSUMS"
  n_new=$((n_new + 1))
done
ok "migrations de l'application : $n_new nouvelle(s), $(wc -l <"$CHECKSUMS" | tr -d ' ') au total"
# PostgREST relira le schéma (événement DDL) ; Supabase le fait aussi via NOTIFY.
psql_as postgres -c "notify pgrst, 'reload schema'" >/dev/null

# -----------------------------------------------------------------------------
# 5. Services
# -----------------------------------------------------------------------------
# Puits SMTP d'abord : il sert aussi les gabarits d'e-mail lus par Auth.
if ! is_running smtp; then
  start_service smtp env SMTP_PORT="$SMTP_PORT" MAIL_HTTP_PORT="$MAIL_HTTP_PORT" MAIL_DIR="$MAIL_DIR" \
    "$NODE_BIN" "$LOCAL_STACK_DIR/smtp-sink.mjs"
fi
if ! is_running auth; then
  start_service auth env "${AUTH_ENV[@]}" "$AUTH_BIN" serve
fi

cat >"$STACK_STATE/postgrest.conf" <<CONF
db-uri = "postgres://authenticator@127.0.0.1:$PG_PORT/postgres"
db-schemas = "public"
db-anon-role = "anon"
db-extra-search-path = "public, extensions"
db-max-rows = 1000
db-pool = 10
db-channel-enabled = true
db-use-legacy-gucs = false
jwt-secret = "$JWT_SECRET"
jwt-secret-is-base64 = false
server-host = "127.0.0.1"
server-port = $REST_PORT
log-level = "error"
CONF
chmod 600 "$STACK_STATE/postgrest.conf"
if ! is_running postgrest; then
  start_service postgrest "$POSTGREST_BIN" "$STACK_STATE/postgrest.conf"
fi

if ! is_running storage; then
  start_service storage env STORAGE_PORT="$STORAGE_PORT" JWT_SECRET="$JWT_SECRET" STORAGE_DIR="$STORAGE_DIR" \
    PG_HOST=127.0.0.1 PG_PORT="$PG_PORT" PG_USER=supabase_storage_admin PG_DATABASE=postgres \
    "$NODE_BIN" "$LOCAL_STACK_DIR/storage-emulator.mjs"
fi
if ! is_running gateway; then
  start_service gateway env GATEWAY_PORT="$GATEWAY_PORT" ANON_KEY="$ANON_KEY" SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" \
    AUTH_PORT="$AUTH_PORT" REST_PORT="$REST_PORT" STORAGE_PORT="$STORAGE_PORT" \
    CORS_ORIGINS="$SITE_URL,http://127.0.0.1:3000" \
    "$NODE_BIN" "$LOCAL_STACK_DIR/gateway.mjs"
fi

for svc in "auth:$AUTH_PORT" "postgrest:$REST_PORT" "smtp:$MAIL_HTTP_PORT" "storage:$STORAGE_PORT" "gateway:$GATEWAY_PORT"; do
  name="${svc%%:*}"
  port="${svc##*:}"
  if ! wait_for_port "$name" "$port" 30 "$(cat "$(pid_file "$name")")"; then
    tail -n 30 "$LOG_DIR/$name.log" >&2
    die "le service $name ne répond pas sur le port $port (journal : $LOG_DIR/$name.log)"
  fi
done

# Vérifications de bout en bout à travers la passerelle.
check() {
  local label="$1" url="$2" code
  for _ in $(seq 1 50); do
    code="$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $ANON_KEY" "$url" || true)"
    [[ "$code" == "200" ]] && { ok "$label"; return 0; }
    sleep 0.2
  done
  die "$label : HTTP $code ($url)"
}
check "Auth     $API_URL/auth/v1   ($("$AUTH_BIN" version 2>/dev/null))" "$API_URL/auth/v1/health"
check "REST     $API_URL/rest/v1   (PostgREST $("$POSTGREST_BIN" --help 2>&1 | sed -n 's/.*PostgREST \([0-9.]*\).*/\1/p' | head -n1))" "$API_URL/rest/v1/"
check "Storage  $API_URL/storage/v1 (émulateur)" "$API_URL/storage/v1/status"
check "E-mails  http://127.0.0.1:$MAIL_HTTP_PORT/messages (puits SMTP)" "http://127.0.0.1:$MAIL_HTTP_PORT/health"

echo
ok "${C_BOLD}Pile locale prête${C_RESET} — API : $API_URL · Postgres : postgresql://postgres@127.0.0.1:$PG_PORT/postgres"
echo "   Variables de l'application : $APP_ENV_FILE"
echo "   Journaux : $LOG_DIR · Arrêt : npm run stack:down · Remise à zéro : npm run stack:reset"
echo "   Realtime, OAuth Google/Apple et transformations d'images ne sont PAS fournis (docs/TESTING.md)."
