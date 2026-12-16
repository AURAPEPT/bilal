#!/usr/bin/env bash
# Installation de Report-dresser sur un serveur Ubuntu 24.04 LTS neuf (VPS).
# À lancer en root (ou avec sudo) :
#   curl -fsSL https://raw.githubusercontent.com/AURAPEPT/bilal/claude/gracious-pascal-yphy7h/report-dresser/deploy/installer-serveur.sh -o installer.sh
#   sudo bash installer.sh
# Le script peut être relancé sans risque : il met à jour le code et redémarre l'application.
set -euo pipefail
# fichiers créés lisibles par tous mais modifiables par root seulement
umask 022

REPO="https://github.com/AURAPEPT/bilal.git"
BRANCH="${BRANCH:-claude/gracious-pascal-yphy7h}"
DIR="/opt/report-dresser"
DEPLOY="$DIR/report-dresser/deploy"

[ "$(id -u)" -eq 0 ] || { echo "Lancez ce script en root : sudo bash $0"; exit 1; }
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || echo "Attention : script prévu pour Ubuntu (système détecté : ${PRETTY_NAME:-inconnu})."

echo "==> 1/5 Mises à jour du système"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -y -q
# mises à jour de sécurité automatiques
apt-get install -y -q unattended-upgrades git ca-certificates curl ufw

echo "==> 2/5 Docker (dépôt officiel Docker)"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<SRC
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
SRC
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "==> 3/5 Pare-feu : SSH, HTTP et HTTPS uniquement"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "==> 4/5 Code de Report-dresser"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$DIR" reset --hard FETCH_HEAD
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$DIR"
fi

if [ ! -f "$DEPLOY/.env" ]; then
  echo
  read -r -p "Nom de domaine du site (ex. report.mon-entreprise.fr) : " DOMAIN
  # accepte aussi « https://report.exemple.fr/ » : on garde seulement le nom
  DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
  [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "Nom de domaine invalide : « $DOMAIN »"; exit 1; }
  # .env contiendra des mots de passe : lisible par root seulement
  ( umask 077; sed -e "s#^DOMAIN=.*#DOMAIN=$DOMAIN#" -e "s#^PUBLIC_URL=.*#PUBLIC_URL=https://$DOMAIN#" "$DEPLOY/.env.example" > "$DEPLOY/.env" )
  echo "Réglages enregistrés dans $DEPLOY/.env (mail : à compléter plus tard, voir DEPLOIEMENT.md)."
fi

echo "==> 5/5 Démarrage (la première fois : quelques minutes)"
cd "$DEPLOY"
docker compose up -d --build
docker image prune -f >/dev/null

echo
echo "Report-dresser est démarré : https://$(grep -E '^DOMAIN=' .env | cut -d= -f2)"
echo "Première installation : le code à saisir sur le site est :"
sleep 5
docker compose logs app 2>/dev/null | grep -o "code d'installation = .*" | tail -1 || echo "(pas de code : l'installation a déjà été faite)"
