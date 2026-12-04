#!/usr/bin/env bash
# =============================================================================
# Banc de test de la base Entre-Deux, SANS Docker.
#
#   1. crée un cluster PostgreSQL temporaire (détruit à la fin) ;
#   2. applique supabase/tests/00_supabase_stub.sql (imitation de Supabase) ;
#   3. applique supabase/migrations/*.sql dans l'ordre ;
#   4. applique supabase/tests/01_helpers.sql puis chaque scénario
#      supabase/tests/[1-9]*.sql (chacun dans une transaction annulée).
#
# Usage :  scripts/test-db.sh            (depuis entre-deux-app/)
# Options (variables d'environnement) :
#   PG_BIN=/usr/lib/postgresql/16/bin    binaires PostgreSQL (détection auto sinon)
#   PG_TEST_PORT=54329                   port du cluster temporaire
#   PG_SYSTEM_USER=postgres              utilisateur système si lancé en root
#   VERBOSE=1                            affiche chaque vérification « ok - … »
# Code de sortie : 0 si tout est vert, 1 sinon.
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$ROOT/supabase/migrations"
TESTS_DIR="$ROOT/supabase/tests"
PORT="${PG_TEST_PORT:-54329}"
VERBOSE="${VERBOSE:-0}"

if [[ -t 1 ]]; then
  GREEN=$'\033[32m'; RED=$'\033[31m'; BOLD=$'\033[1m'; DIM=$'\033[2m'; RESET=$'\033[0m'
else
  GREEN=""; RED=""; BOLD=""; DIM=""; RESET=""
fi

die() { echo "${RED}✘ $*${RESET}" >&2; exit 1; }

# --- Binaires PostgreSQL ------------------------------------------------------
PG_BIN="${PG_BIN:-}"
if [[ -z "$PG_BIN" ]]; then
  for version in 17 16 15; do
    if [[ -x "/usr/lib/postgresql/$version/bin/initdb" ]]; then
      PG_BIN="/usr/lib/postgresql/$version/bin"
      break
    fi
  done
fi
if [[ -z "$PG_BIN" ]] && command -v initdb >/dev/null 2>&1; then
  PG_BIN="$(dirname "$(command -v initdb)")"
fi
[[ -n "$PG_BIN" && -x "$PG_BIN/initdb" ]] || die "initdb introuvable : installe PostgreSQL 15+ ou définis PG_BIN."
PSQL_BIN="$PG_BIN/psql"
[[ -x "$PSQL_BIN" ]] || PSQL_BIN="$(command -v psql || true)"
[[ -n "$PSQL_BIN" ]] || die "psql introuvable."

# --- Cluster temporaire ------------------------------------------------------
WORKDIR="$(mktemp -d "${TMPDIR:-/tmp}/entre-deux-db.XXXXXX")"
DATA="$WORKDIR/data"

# initdb/postgres refusent de tourner en root : on passe par un utilisateur système.
as_pg() { "$@"; }
if [[ "$(id -u)" == "0" ]]; then
  PG_SYSTEM_USER="${PG_SYSTEM_USER:-postgres}"
  id "$PG_SYSTEM_USER" >/dev/null 2>&1 || die "utilisateur système « $PG_SYSTEM_USER » absent (définis PG_SYSTEM_USER)."
  chown "$PG_SYSTEM_USER" "$WORKDIR"
  if command -v runuser >/dev/null 2>&1; then
    as_pg() { runuser -u "$PG_SYSTEM_USER" -- "$@"; }
  else
    as_pg() { su -s /bin/sh "$PG_SYSTEM_USER" -c "$(printf '%q ' "$@")"; }
  fi
fi

cleanup() {
  as_pg "$PG_BIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

echo "${BOLD}Entre-Deux — tests de la base${RESET} ${DIM}($("$PG_BIN/postgres" --version))${RESET}"

as_pg "$PG_BIN/initdb" -D "$DATA" -U postgres -A trust -E UTF8 --no-locale >"$WORKDIR/initdb.log" 2>&1 \
  || { cat "$WORKDIR/initdb.log" >&2; die "initdb a échoué."; }
as_pg "$PG_BIN/pg_ctl" -D "$DATA" -l "$WORKDIR/server.log" -w \
  -o "-k $WORKDIR -p $PORT -c listen_addresses='' -c fsync=off -c synchronous_commit=off" start >/dev/null \
  || { cat "$WORKDIR/server.log" >&2; die "le serveur PostgreSQL n'a pas démarré."; }

PSQL=("$PSQL_BIN" -X -v ON_ERROR_STOP=1 -h "$WORKDIR" -p "$PORT" -U postgres -d postgres)

# Applique un fichier SQL ; en cas d'erreur, affiche la sortie et arrête tout.
apply() {
  local label="$1" file="$2" out
  out="$WORKDIR/out.log"
  if ! "${PSQL[@]}" -q -f "$file" >"$out" 2>&1; then
    printf '  %-46s %s\n' "$label" "${RED}ÉCHEC${RESET}"
    echo >&2
    grep -v '^ok - \|NOTICE:  ok - ' "$out" | tail -n 40 >&2 || true
    exit 1
  fi
  printf '  %-46s %s\n' "$label" "${GREEN}ok${RESET}"
}

# --- 1. Stub Supabase ---------------------------------------------------------
echo "${BOLD}Préparation${RESET}"
apply "stub Supabase (00_supabase_stub.sql)" "$TESTS_DIR/00_supabase_stub.sql"

# --- 2. Migrations ------------------------------------------------------------
shopt -s nullglob
migrations=("$MIGRATIONS_DIR"/*.sql)
(( ${#migrations[@]} > 0 )) || die "aucune migration dans $MIGRATIONS_DIR"
for migration in "${migrations[@]}"; do
  apply "migration $(basename "$migration")" "$migration"
done

# --- 3. Aides de test --------------------------------------------------------
apply "aides de test (01_helpers.sql)" "$TESTS_DIR/01_helpers.sql"

# --- 4. Scénarios -------------------------------------------------------------
echo "${BOLD}Scénarios${RESET}"
total_checks=0
total_files=0
for test_file in "$TESTS_DIR"/[1-9]*.sql; do
  name="$(basename "$test_file")"
  out="$WORKDIR/$name.log"
  # -o /dev/null : on ne garde que les NOTICE « ok - … » et les erreurs.
  if "${PSQL[@]}" -q -o /dev/null -f "$test_file" >"$out" 2>&1; then
    checks="$(grep -c 'ok - ' "$out" || true)"
    total_checks=$((total_checks + checks))
    total_files=$((total_files + 1))
    printf '  %-46s %s\n' "$name" "${GREEN}${checks} vérifications ok${RESET}"
    if [[ "$VERBOSE" == "1" ]]; then
      sed -n 's/.*ok - /      ✓ /p' "$out"
    fi
  else
    printf '  %-46s %s\n' "$name" "${RED}ÉCHEC${RESET}"
    echo >&2
    echo "${RED}Sortie (fin) :${RESET}" >&2
    grep -v 'ok - ' "$out" | tail -n 30 >&2 || true
    exit 1
  fi
done

(( total_files > 0 )) || die "aucun scénario trouvé dans $TESTS_DIR"
echo
echo "${GREEN}${BOLD}✔ ${total_files} fichiers de scénarios, ${total_checks} vérifications : tout est vert.${RESET}"
