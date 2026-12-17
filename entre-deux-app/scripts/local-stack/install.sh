#!/usr/bin/env bash
# =============================================================================
# Installe les binaires de la pile locale à partir des REGISTRES DE PAQUETS
# uniquement (aucun téléchargement direct depuis github.com) :
#
#   * Auth (GoTrue)  : source du module Go `github.com/supabase/auth` servi par
#                      proxy.golang.org (pseudo-version de master), compilé avec
#                      la chaîne Go demandée par son go.mod (GOTOOLCHAIN=auto,
#                      elle aussi servie par proxy.golang.org) ;
#   * PostgREST      : paquet Hackage `postgrest` compilé avec cabal-install ;
#                      Hackage s'arrête à postgrest-9.0.1 (base < 4.16), que le
#                      GHC 9.4 d'Ubuntu 24.04 ne peut pas compiler : on utilise
#                      GHC 8.8.4 du dépôt apt Ubuntu 22.04 (jammy), extrait dans
#                      un préfixe privé (rien n'est installé dans /usr).
#
# Usage : scripts/local-stack/install.sh [auth|postgrest|all] [--force]
# Durée : Auth ≈ 2 min ; PostgREST ≈ 30–60 min (première fois, 4 cœurs).
# Résultat : $STACK_HOME/bin/{auth,postgrest}, $STACK_HOME/VERSIONS.
# =============================================================================
set -euo pipefail
# shellcheck source=./env.sh
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

# --- Versions figées -----------------------------------------------------------
AUTH_MODULE="github.com/supabase/auth"
AUTH_VERSION="v1.11.1-0.20261202111247-de07a71a7245" # master @ de07a71 (2026-12-02), après la v2.199.0
AUTH_COMMIT="de07a71a7245"
AUTH_LABEL="v2.199.0+master.de07a71"
POSTGREST_VERSION="9.0.1"
GHC_DEB_VERSION="8.8.4-3" # paquet `ghc` d'Ubuntu 22.04 (jammy)
GHC_VERSION="8.8.4"
# Clés racines actuelles de Hackage (root.json v8, expire 2027-07-31). cabal-install
# 3.8 embarque d'anciennes clés : sans cette liste, `cabal update` échoue
# (« root.json does not have enough signatures »).
HACKAGE_ROOT_KEYS="fe331502606802feac15e514d9b9ea83fee8b6ffef71335479a2e68d84adc6b0,1ea9ba32c526d1cc91ab5e5bd364ec5e9e8cb67179a471872f6e26f0ae773d42,0a5c7ea47cd1b15f01f5f51a33adda7e655bc0f0b0615baa8e271f4c3351e21d,51f0161b906011b52c6613376b1ae937670da69322113a246a09f807c62f6921,c7de58fc6a224b92b5b513f26fbb8b370f2d97c7cfe0075a951314a55734be93,d26e46f3b631aae1433b89379a6c68bd417eb5d1c408f0643dcc07757fece522"

TARGET="${1:-all}"
FORCE=0
for a in "$@"; do [[ "$a" == "--force" ]] && FORCE=1; done

mkdir -p "$STACK_HOME/bin" "$STACK_HOME/share" "$STACK_HOME/build"

record_version() {
  local key="$1" value="$2" f="$STACK_HOME/VERSIONS"
  touch "$f"
  grep -v "^$key=" "$f" >"$f.tmp" || true
  echo "$key=$value" >>"$f.tmp"
  mv "$f.tmp" "$f"
}

# -----------------------------------------------------------------------------
# Auth (GoTrue)
# -----------------------------------------------------------------------------
install_auth() {
  if [[ -x "$AUTH_BIN" && -d "$AUTH_MIGRATIONS_DIR" && "$FORCE" == "0" ]]; then
    ok "Auth déjà installé ($("$AUTH_BIN" version 2>/dev/null || echo '?'))"
    return
  fi
  command -v go >/dev/null || die "go introuvable (Go ≥ 1.21 requis pour GOTOOLCHAIN=auto)"
  log "Auth : téléchargement de $AUTH_MODULE@$AUTH_VERSION via proxy.golang.org…"
  local tmp src fork build
  tmp="$(mktemp -d)"
  # Hors de tout module : `go mod download` résout via GOPROXY (proxy.golang.org).
  src="$(cd "$tmp" && GOFLAGS=-mod=mod go mod download -json "$AUTH_MODULE@$AUTH_VERSION" | sed -n 's/.*"Dir": "\(.*\)",*/\1/p')"
  # Le go.mod remplace github.com/joho/godotenv par ./internal/forks/godotenv, un
  # module imbriqué ABSENT de l'archive du module parent : on le récupère au même
  # commit, toujours via le proxy.
  fork="$(cd "$tmp" && GOFLAGS=-mod=mod go mod download -json "$AUTH_MODULE/internal/forks/godotenv@$AUTH_COMMIT" | sed -n 's/.*"Dir": "\(.*\)",*/\1/p')"
  rm -rf "$tmp"
  [[ -d "$src" && -d "$fork" ]] || die "téléchargement du module Auth impossible"

  build="$STACK_HOME/build/auth-$AUTH_VERSION"
  rm -rf "$build"
  mkdir -p "$build"
  cp -r "$src/." "$build/"
  mkdir -p "$build/internal/forks/godotenv"
  cp -r "$fork/." "$build/internal/forks/godotenv/"
  chmod -R u+w "$build"

  log "Auth : compilation (la chaîne Go exigée par go.mod est récupérée automatiquement)…"
  (cd "$build" && CGO_ENABLED=0 go build -buildvcs=false -trimpath \
    -ldflags "-X github.com/supabase/auth/internal/utilities.Version=$AUTH_LABEL" \
    -o "$AUTH_BIN" .)
  rm -rf "$AUTH_MIGRATIONS_DIR"
  mkdir -p "$(dirname "$AUTH_MIGRATIONS_DIR")"
  cp -r "$build/migrations" "$AUTH_MIGRATIONS_DIR"
  record_version auth "$AUTH_LABEL ($AUTH_MODULE@$AUTH_VERSION)"
  ok "Auth installé : $AUTH_BIN ($("$AUTH_BIN" version))"
}

# -----------------------------------------------------------------------------
# GHC 8.8.4 (Ubuntu jammy) dans un préfixe privé
# -----------------------------------------------------------------------------
GHC_PREFIX="$STACK_HOME/toolchains/ghc-$GHC_VERSION"
GHC_BIN="$GHC_PREFIX/usr/bin"

install_ghc() {
  if [[ -x "$GHC_BIN/ghc-$GHC_VERSION" ]] && "$GHC_BIN/ghc-$GHC_VERSION" --version >/dev/null 2>&1; then
    return
  fi
  local apt_dir="$STACK_HOME/apt-jammy" deb
  mkdir -p "$apt_dir/lists/partial" "$apt_dir/cache/archives/partial" "$apt_dir/debs"
  echo "deb [signed-by=/usr/share/keyrings/ubuntu-archive-keyring.gpg] http://archive.ubuntu.com/ubuntu jammy main universe" \
    >"$apt_dir/sources.list"
  local opts=(
    -o "Dir::Etc::SourceList=$apt_dir/sources.list" -o Dir::Etc::SourceParts=/nonexistent
    -o "Dir::State::Lists=$apt_dir/lists" -o "Dir::Cache=$apt_dir/cache"
    -o APT::Architecture=amd64 -o Acquire::Languages=none
    -o APT::Sandbox::User=root
  )
  log "GHC : index apt d'Ubuntu 22.04 (jammy) dans un état apt séparé…"
  apt-get "${opts[@]}" update -qq
  (cd "$apt_dir/debs" && apt-get "${opts[@]}" download "ghc=$GHC_DEB_VERSION")
  deb="$(ls "$apt_dir"/debs/ghc_*_amd64.deb | head -n1)"
  rm -rf "$GHC_PREFIX"
  mkdir -p "$GHC_PREFIX"
  dpkg-deb -x "$deb" "$GHC_PREFIX"
  # Relocalisation : scripts d'enveloppe, base de paquets, cache.
  local f
  for f in "$GHC_BIN"/*; do
    [[ -L "$f" ]] && continue
    sed -i -e "s#\"/usr/lib/ghc#\"$GHC_PREFIX/usr/lib/ghc#g" -e "s#\"/usr/bin\"#\"$GHC_BIN\"#g" \
      -e "s#\"/usr/share\"#\"$GHC_PREFIX/usr/share\"#g" -e "s#exec \"/usr/bin/ghc-$GHC_VERSION\"#exec \"$GHC_BIN/ghc-$GHC_VERSION\"#" "$f"
  done
  rm -f "$GHC_PREFIX/usr/lib/ghc/package.conf.d"
  ln -s "$GHC_PREFIX/var/lib/ghc/package.conf.d" "$GHC_PREFIX/usr/lib/ghc/package.conf.d"
  sed -i -e "s#/usr/lib/ghc#$GHC_PREFIX/usr/lib/ghc#g" -e "s#/usr/share/#$GHC_PREFIX/usr/share/#g" \
    "$GHC_PREFIX"/var/lib/ghc/package.conf.d/*.conf
  "$GHC_BIN/ghc-pkg" recache
  "$GHC_BIN/ghc-$GHC_VERSION" --version
}

# -----------------------------------------------------------------------------
# PostgREST (Hackage)
# -----------------------------------------------------------------------------
install_postgrest() {
  if [[ -x "$POSTGREST_BIN" && "$FORCE" == "0" ]]; then
    ok "PostgREST déjà installé ($("$POSTGREST_BIN" --help 2>&1 | sed -n 's/^ *\(PostgREST [0-9.]*\).*/\1/p'))"
    return
  fi
  local missing=()
  command -v cabal >/dev/null || missing+=(cabal-install)
  command -v pg_config >/dev/null || missing+=(libpq-dev)
  [[ -f /usr/include/zlib.h ]] || missing+=(zlib1g-dev)
  [[ -f /usr/include/gmp.h || -f /usr/include/x86_64-linux-gnu/gmp.h ]] || missing+=(libgmp-dev)
  command -v x86_64-linux-gnu-ld.gold >/dev/null || missing+=(binutils)
  if ((${#missing[@]} > 0)); then
    [[ "$(id -u)" == "0" ]] || die "paquets apt manquants : ${missing[*]} (installe-les avec sudo apt-get install)"
    log "apt-get install ${missing[*]}"
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${missing[@]}"
  fi
  install_ghc

  export CABAL_DIR="$STACK_HOME/cabal"
  mkdir -p "$CABAL_DIR"
  if [[ ! -f "$CABAL_DIR/config" ]]; then
    cabal user-config init >/dev/null
  fi
  if ! grep -q "root-keys: $HACKAGE_ROOT_KEYS" "$CABAL_DIR/config"; then
    python3 - "$CABAL_DIR/config" "$HACKAGE_ROOT_KEYS" <<'PY'
import re, sys
path, keys = sys.argv[1], sys.argv[2]
text = open(path).read()
block = ("repository hackage.haskell.org\n  url: https://hackage.haskell.org/\n  secure: True\n"
         f"  root-keys: {keys}\n  key-threshold: 3\n")
text = re.sub(r"repository hackage\.haskell\.org\n(?:[ \t]+.*\n)*", block, text, count=1)
open(path, "w").write(text)
PY
  fi
  log "PostgREST : index Hackage…"
  cabal update
  log "PostgREST $POSTGREST_VERSION : compilation avec GHC $GHC_VERSION (long : ≈ 30–60 min la première fois)…"
  # bytestring ≥ 0.10.12 : postgrest-9.0.1 utilise Data.ByteString.Char8.strip,
  # absent du bytestring 0.10.10 livré avec GHC 8.8 (borne trop large dans le .cabal).
  (cd "$STACK_HOME/build" && PATH="$GHC_BIN:$PATH" cabal install "postgrest-$POSTGREST_VERSION" \
    --with-compiler="$GHC_BIN/ghc-$GHC_VERSION" --with-hc-pkg="$GHC_BIN/ghc-pkg-$GHC_VERSION" \
    --constraint='bytestring>=0.10.12' -j"$(nproc)" \
    --install-method=copy --installdir="$STACK_HOME/bin" --overwrite-policy=always)
  record_version postgrest "$POSTGREST_VERSION (Hackage, GHC $GHC_VERSION de Ubuntu jammy, cabal $(cabal --numeric-version))"
  ok "PostgREST installé : $POSTGREST_BIN"
}

case "$TARGET" in
  auth) install_auth ;;
  postgrest) install_postgrest ;;
  all | --force) install_auth; install_postgrest ;;
  *) die "usage : $0 [auth|postgrest|all] [--force]" ;;
esac
record_version postgresql "$("$PG_BIN/postgres" --version)"
record_version node "$(node --version)"
