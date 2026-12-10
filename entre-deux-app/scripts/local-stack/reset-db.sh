#!/usr/bin/env bash
# Remise à zéro complète : arrêt, effacement des données (base, fichiers Storage,
# e-mails, journaux), puis redémarrage avec toutes les migrations ré-appliquées.
#   --no-start : efface sans redémarrer.
set -euo pipefail
# shellcheck source=./env.sh
source "$(dirname "${BASH_SOURCE[0]}")/env.sh"

"$LOCAL_STACK_DIR/down.sh"
case "$STACK_STATE" in
  "" | "/" | "$HOME") die "STACK_STATE suspect ($STACK_STATE) : rien n'est effacé" ;;
esac
rm -rf "$STACK_STATE"
ok "données effacées ($STACK_STATE)"
[[ "${1:-}" == "--no-start" ]] && exit 0
exec "$LOCAL_STACK_DIR/up.sh"
