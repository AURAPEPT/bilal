# shellcheck shell=bash
# =============================================================================
# Pile locale « compatible Supabase » SANS Docker — configuration partagée.
# Sourcé par up.sh, down.sh, reset-db.sh, install.sh, status.sh.
# Toutes les valeurs sont surchargeables par variable d'environnement.
# =============================================================================

LOCAL_STACK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="$(cd "$LOCAL_STACK_DIR/../.." && pwd)"

# Binaires compilés (durables, hors du dépôt) : bin/auth, bin/postgrest, toolchains/…
STACK_HOME="${ENTRE_DEUX_STACK_HOME:-$HOME/.local/share/entre-deux-stack}"
# État d'exécution (jetable) : données Postgres, fichiers Storage, journaux, PID.
STACK_STATE="${ENTRE_DEUX_STACK_STATE:-${TMPDIR:-/tmp}/entre-deux-stack}"

PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
PG_SYSTEM_USER="${PG_SYSTEM_USER:-postgres}"   # initdb/postgres refusent root

# Ports (mêmes conventions que `supabase start` quand elles existent).
PG_PORT="${LOCAL_STACK_PG_PORT:-54322}"
GATEWAY_PORT="${LOCAL_STACK_GATEWAY_PORT:-54321}"
MAIL_HTTP_PORT="${LOCAL_STACK_MAIL_HTTP_PORT:-54324}"   # API du puits SMTP (≈ Inbucket)
SMTP_PORT="${LOCAL_STACK_SMTP_PORT:-54325}"
STORAGE_PORT="${LOCAL_STACK_STORAGE_PORT:-54326}"
AUTH_PORT="${LOCAL_STACK_AUTH_PORT:-9999}"
REST_PORT="${LOCAL_STACK_REST_PORT:-3001}"

SITE_URL="${LOCAL_STACK_SITE_URL:-http://localhost:3000}"
API_URL="http://127.0.0.1:${GATEWAY_PORT}"

# Secret JWT partagé (HS256) : même valeur par défaut que `supabase start`,
# donc des clés anon/service_role stables d'un démarrage à l'autre
# (le build Next.js embarque NEXT_PUBLIC_SUPABASE_ANON_KEY).
# Valeur publique de développement : NE JAMAIS l'utiliser en production.
JWT_SECRET="${LOCAL_STACK_JWT_SECRET:-super-secret-jwt-token-with-at-least-32-characters-long}"

# Fichier d'environnement de l'application (ignoré par git via .env*).
APP_ENV_FILE="${LOCAL_STACK_APP_ENV_FILE:-$APP_ROOT/.env.e2e}"

PGDATA_DIR="$STACK_STATE/pgdata"
PG_SOCKET_DIR="$STACK_STATE/pgsocket"
LOG_DIR="$STACK_STATE/logs"
RUN_DIR="$STACK_STATE/run"
STORAGE_DIR="$STACK_STATE/storage"
MAIL_DIR="$STACK_STATE/mail"
KEYS_FILE="$STACK_STATE/keys.env"

AUTH_BIN="$STACK_HOME/bin/auth"
AUTH_MIGRATIONS_DIR="$STACK_HOME/share/auth/migrations"
POSTGREST_BIN="$STACK_HOME/bin/postgrest"

NODE_BIN="${NODE_BIN:-$(command -v node || true)}"

if [[ -t 1 ]]; then
  C_GREEN=$'\033[32m'; C_RED=$'\033[31m'; C_YELLOW=$'\033[33m'; C_BOLD=$'\033[1m'; C_DIM=$'\033[2m'; C_RESET=$'\033[0m'
else
  C_GREEN=""; C_RED=""; C_YELLOW=""; C_BOLD=""; C_DIM=""; C_RESET=""
fi

log()  { echo "${C_DIM}[local-stack]${C_RESET} $*"; }
ok()   { echo "${C_GREEN}✔${C_RESET} $*"; }
warn() { echo "${C_YELLOW}⚠ $*${C_RESET}" >&2; }
die()  { echo "${C_RED}✘ $*${C_RESET}" >&2; exit 1; }

# Exécute une commande en tant qu'utilisateur système non-root (pour initdb/pg_ctl).
as_pg() {
  if [[ "$(id -u)" == "0" ]]; then
    runuser -u "$PG_SYSTEM_USER" -- "$@"
  else
    "$@"
  fi
}

# psql en super-utilisateur (supabase_admin) ou sous un autre rôle.
psql_as() {
  local role="$1"; shift
  "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PG_PORT" -U "$role" -d postgres "$@"
}

pid_file() { echo "$RUN_DIR/$1.pid"; }

is_running() {
  local pf; pf="$(pid_file "$1")"
  [[ -f "$pf" ]] && kill -0 "$(cat "$pf")" 2>/dev/null
}

port_open() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

wait_for_port() {
  local name="$1" port="$2" timeout="${3:-30}" i
  for ((i = 0; i < timeout * 10; i++)); do
    if port_open "$port"; then return 0; fi
    if [[ -n "${4:-}" ]] && ! kill -0 "$4" 2>/dev/null; then
      return 1
    fi
    sleep 0.1
  done
  return 1
}

# Démarre un service en arrière-plan (détaché), journal dans $LOG_DIR/<name>.log.
start_service() {
  local name="$1"; shift
  local logf="$LOG_DIR/$name.log"
  : >"$logf"
  setsid "$@" >>"$logf" 2>&1 < /dev/null &
  echo $! >"$(pid_file "$name")"
}

stop_service() {
  local name="$1" pf pid i
  pf="$(pid_file "$name")"
  [[ -f "$pf" ]] || return 0
  pid="$(cat "$pf")"
  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    for ((i = 0; i < 50; i++)); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.1
    done
    kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$pf"
}
