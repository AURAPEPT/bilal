#!/usr/bin/env bash
# Installation de Report-dresser sur un serveur Linux 64 bits :
#   - un VPS neuf (Ubuntu 24.04 LTS conseillé) ;
#   - ou un serveur déjà en service chez vous (Debian 12/13, Ubuntu, Raspberry Pi OS 64 bits) : les
#     programmes déjà installés ne sont pas touchés et le script demande avant d'activer un pare-feu.
# À lancer en root (ou avec sudo) :
#   curl -fsSL https://raw.githubusercontent.com/AURAPEPT/bilal/claude/gracious-pascal-yphy7h/report-dresser/deploy/installer-serveur.sh -o installer.sh
#   sudo bash installer.sh
# Le script peut être relancé sans risque : il met à jour le code et redémarre l'application.
# Options : FIREWALL=oui (activer le pare-feu sans question) ou FIREWALL=non (ne jamais y toucher).
#           MODELE=/chemin/Logiciel.xlsm : installe ce classeur comme modèle de référence (importé tout
#           seul au premier démarrage, remplaçable dans Administration › Modèle Excel). Il reste sur ce
#           serveur et n'est jamais envoyé ailleurs.
set -euo pipefail
# fichiers créés lisibles par tous mais modifiables par root seulement
umask 022

REPO="https://github.com/AURAPEPT/bilal.git"
BRANCH="${BRANCH:-claude/gracious-pascal-yphy7h}"
DIR="/opt/report-dresser"
DEPLOY="$DIR/report-dresser/deploy"
CONF="/etc/report-dresser"
FIREWALL="${FIREWALL:-auto}"
MODELE="${MODELE:-}"

[ "$(id -u)" -eq 0 ] || { echo "Lancez ce script en root : sudo bash $0"; exit 1; }
if [ -n "$MODELE" ]; then
  [ -f "$MODELE" ] || { echo "MODELE : fichier introuvable : $MODELE"; exit 1; }
  # un classeur .xlsm est une archive ZIP : il commence par « PK »
  [ "$(head -c 2 "$MODELE")" = "PK" ] || { echo "MODELE : ce fichier n'est pas un classeur Excel (.xlsm) : $MODELE"; exit 1; }
fi
. /etc/os-release
a_apt() { command -v apt-get >/dev/null 2>&1; }

# Système 64 bits obligatoire. Sur Raspberry Pi, le noyau peut être 64 bits avec un système 32 bits :
# c'est l'architecture des paquets qui compte.
ARCH="$(dpkg --print-architecture 2>/dev/null || uname -m)"
case "$ARCH" in
  amd64|arm64|x86_64|aarch64) ;;
  *) echo "Système $ARCH non pris en charge : il faut un Linux 64 bits (amd64 ou arm64)."
     echo "Sur un Raspberry Pi, installez Raspberry Pi OS 64 bits."
     exit 1 ;;
esac

# dépôt Docker officiel à utiliser : Ubuntu et dérivés, ou Debian et dérivés (Raspberry Pi OS 64 bits…)
DOCKER_OS=""; SUITE=""
case " ${ID:-} ${ID_LIKE:-} " in
  *" ubuntu "*) DOCKER_OS=ubuntu; SUITE="${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}" ;;
  *" debian "*) DOCKER_OS=debian; SUITE="${VERSION_CODENAME:-}" ;;
  *) echo "Attention : système non testé (${PRETTY_NAME:-inconnu}). Prévu pour Ubuntu, Debian et Raspberry Pi OS." ;;
esac

MEM=$(awk '/^MemTotal:/ { print int($2 / 1024) }' /proc/meminfo)
[ "$MEM" -ge 1500 ] || echo "Attention : ${MEM} Mo de mémoire. 2 Go sont conseillés (fabrication des PDF)."

# Ports joignables depuis le réseau, ouverts par d'autres programmes que SSH, Docker et le site.
# 68/546 : client DHCP ; 5353 et 1900 : découverte du réseau local (déjà permise par ufw).
autres_ports() {
  ss -H -lntup 2>/dev/null | awk '
    { n = split($5, a, ":"); port = a[n]; hote = substr($5, 1, length($5) - length(port) - 1) }
    hote ~ /^127\./ || hote ~ /^\[::1\]/ || hote ~ /%lo$/ { next }
    port == 22 || port == 80 || port == 443 || port == 68 || port == 546 || port == 5353 || port == 1900 { next }
    /"(sshd|docker-proxy)"/ { next }
    { print $1 "/" port }' | sort -u | paste -sd' ' - || true
}
# conteneurs Docker qui ne sont pas ceux de Report-dresser
autres_conteneurs() {
  command -v docker >/dev/null 2>&1 || return 0
  docker ps --format '{{.Names}};{{.Label "com.docker.compose.project"}}' 2>/dev/null |
    awk -F';' '$2 != "report-dresser" { print $1 }' | paste -sd' ' - || true
}
# ports sur lesquels le serveur SSH attend des connexions
ports_ssh() { ss -H -ltnp 2>/dev/null | awk '/"sshd"/ { n = split($4, a, ":"); print a[n] }' | sort -u || true; }
# programmes qui occupent déjà les ports 80 ou 443
occupants_web() {
  ss -H -ltnp '( sport = :80 or sport = :443 )' 2>/dev/null |
    grep -o 'users:(("[^"]*"' | cut -d'"' -f2 | sort -u | paste -sd' ' - || true
}
# Caddy a besoin des ports 80 et 443 : on s'arrête avant toute modification s'ils sont déjà pris
# (sauf par le Caddy de Report-dresser lui-même, lors d'une mise à jour)
verifier_ports_web() {
  local occ; occ="$(occupants_web)"
  [ -n "$occ" ] || return 0
  if [ -f "$DEPLOY/.env" ] && command -v docker >/dev/null 2>&1 &&
     [ -n "$(cd "$DEPLOY" && docker compose ps -q caddy 2>/dev/null)" ]; then
    return 0
  fi
  echo "Les ports 80 ou 443 sont déjà utilisés sur ce serveur par : ${occ//docker-proxy/docker-proxy (un autre conteneur Docker)}"
  echo "Report-dresser en a besoin pour le HTTPS. Arrêtez ce programme, ou voyez DEPLOIEMENT.md (serveur chez soi)."
  echo "Installation arrêtée : ni le système, ni Docker, ni le pare-feu n'ont été modifiés."
  exit 1
}

echo "==> 1/6 Paquets du système"
export DEBIAN_FRONTEND=noninteractive
if a_apt; then
  apt-get update -q
  apt-get install -y -q git ca-certificates curl iproute2
else
  for p in git curl ss; do
    command -v "$p" >/dev/null 2>&1 || { echo "Programme manquant : $p. Installez-le, puis relancez le script."; exit 1; }
  done
fi
verifier_ports_web

AUTRES_PORTS="$(autres_ports)"
AUTRES_CONTENEURS="$(autres_conteneurs)"
if [ -z "$AUTRES_PORTS$AUTRES_CONTENEURS" ]; then
  # serveur neuf : tout mettre à jour et activer les mises à jour de sécurité automatiques
  if a_apt; then
    apt-get upgrade -y -q
    apt-get install -y -q unattended-upgrades
    [ -f /etc/apt/apt.conf.d/20auto-upgrades ] ||
      printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
  fi
else
  echo "Serveur déjà en service (ports : ${AUTRES_PORTS:-aucun} ; conteneurs : ${AUTRES_CONTENEURS:-aucun})."
  echo "Ses programmes et ses mises à jour ne sont pas modifiés : pensez à le tenir à jour (apt upgrade)."
fi

echo "==> 2/6 Docker"
if ! command -v docker >/dev/null 2>&1; then
  if ! a_apt || [ -z "$DOCKER_OS" ] || [ -z "$SUITE" ]; then
    echo "Installez Docker pour votre système (https://docs.docker.com/engine/install/), puis relancez le script."
    exit 1
  fi
  # dépôt officiel Docker
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$DOCKER_OS/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<SRC
Types: deb
URIs: https://download.docker.com/linux/$DOCKER_OS
Suites: $SUITE
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
SRC
  if ! apt-get update -q; then
    rm -f /etc/apt/sources.list.d/docker.sources
    echo "Le dépôt Docker ne propose pas ce système (${PRETTY_NAME:-inconnu})."
    echo "Installez Docker à la main (https://docs.docker.com/engine/install/), puis relancez le script."
    exit 1
  fi
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
if command -v systemctl >/dev/null 2>&1 && systemctl cat docker.service >/dev/null 2>&1; then
  systemctl enable --now docker
fi
docker compose version >/dev/null 2>&1 || {
  echo "Docker est installé, mais pas son module « docker compose » (paquet docker-compose-plugin)."
  echo "Installez-le, puis relancez le script."
  exit 1
}

echo "==> 3/6 Pare-feu"
ufw_actif() { command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; }
ouvrir_web() { ufw allow 80/tcp; ufw allow 443/tcp; ufw allow 443/udp; }
if [ "$FIREWALL" = non ]; then
  echo "Pare-feu non modifié (FIREWALL=non) : les ports 80 et 443 doivent rester joignables."
elif ufw_actif; then
  echo "Pare-feu ufw déjà actif : ajout des ports 80 et 443, ses autres règles ne changent pas."
  ouvrir_web
elif command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
  echo "Pare-feu firewalld actif : il n'est pas modifié. Ouvrez-y HTTP et HTTPS :"
  echo "  firewall-cmd --permanent --add-service=http --add-service=https && firewall-cmd --reload"
else
  activer=oui
  if [ -n "$AUTRES_PORTS" ] && [ "$FIREWALL" != oui ]; then
    echo "D'autres programmes attendent des connexions sur ce serveur (ports : $AUTRES_PORTS)."
    echo "Activer le pare-feu ufw les rendrait injoignables depuis les autres appareils du réseau."
    read -r -p "Activer quand même le pare-feu (seuls SSH, 80 et 443 resteront ouverts) ? [o/N] " rep || rep=""
    case "$rep" in o|O|oui|Oui|OUI) ;; *) activer=non ;; esac
  fi
  if [ "$activer" = oui ] && ! command -v ufw >/dev/null 2>&1; then
    if a_apt; then apt-get install -y -q ufw; else activer=non; fi
  fi
  if [ "$activer" = oui ]; then
    ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp
    for p in $(ports_ssh); do ufw allow "$p/tcp"; done
    ouvrir_web
    ufw --force enable
  else
    echo "Pare-feu non activé. Sur la box ou le routeur, ne redirigez vers ce serveur que les ports 80 et 443."
  fi
fi

echo "==> 4/6 Code de Report-dresser"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" fetch --depth 1 origin "$BRANCH"
  git -C "$DIR" reset --hard FETCH_HEAD
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$DIR"
fi

if [ ! -f "$DEPLOY/.env" ]; then
  echo
  read -r -p "Nom de domaine du site (ex. report.mon-entreprise.fr ou report-dresser.duckdns.org) : " DOMAIN
  # accepte aussi « https://report.exemple.fr/ » : on garde seulement le nom
  DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
  [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "Nom de domaine invalide : « $DOMAIN »"; exit 1; }
  # .env contiendra des mots de passe : lisible par root seulement
  ( umask 077; sed -e "s#^DOMAIN=.*#DOMAIN=$DOMAIN#" -e "s#^PUBLIC_URL=.*#PUBLIC_URL=https://$DOMAIN#" "$DEPLOY/.env.example" > "$DEPLOY/.env" )
  echo "Réglages enregistrés dans $DEPLOY/.env (mail : à compléter plus tard, voir DEPLOIEMENT.md)."
fi
DOMAIN="$(grep -E '^DOMAIN=' "$DEPLOY/.env" | cut -d= -f2 || true)"
[ -n "$DOMAIN" ] || { echo "DOMAIN manquant dans $DEPLOY/.env"; exit 1; }

echo "==> 5/6 Adresse IP du nom de domaine"
case "$DOMAIN" in
  *.duckdns.org)
    if [ ! -f "$CONF/duckdns.curl" ]; then
      echo "Adresse DuckDNS : ce serveur peut mettre à jour lui-même son adresse IP chez DuckDNS,"
      echo "utile chez soi, où l'adresse IP de la box peut changer."
      read -r -s -p "Jeton (token) affiché sur duckdns.org une fois connecté, ou Entrée pour passer : " TOKEN || TOKEN=""
      echo
      if [ -n "$TOKEN" ]; then
        [[ "$TOKEN" =~ ^[A-Za-z0-9-]{20,64}$ ]] || { echo "Jeton invalide : copiez-le tel qu'il est affiché sur duckdns.org."; exit 1; }
        SUB="${DOMAIN%.duckdns.org}"; SUB="${SUB##*.}"
        install -d -m 700 "$CONF"
        # fichier de réglages de curl : le jeton n'apparaît ni dans la liste des processus ni dans les journaux
        ( umask 077; printf 'url = "https://www.duckdns.org/update?domains=%s&token=%s&ip="\n' "$SUB" "$TOKEN" > "$CONF/duckdns.curl" )
      fi
    fi
    if [ -f "$CONF/duckdns.curl" ]; then
      command -v cron >/dev/null 2>&1 || { a_apt && apt-get install -y -q cron; } || true
      cat > /usr/local/sbin/report-dresser-duckdns <<'MAJ'
#!/bin/sh
# Report-dresser : met à jour l'adresse IP de l'adresse DuckDNS (lancé toutes les 5 minutes par cron).
# Le nom et le jeton sont dans /etc/report-dresser/duckdns.curl, lisible par root seulement.
reponse=$(curl -4 -fsS --max-time 30 -K /etc/report-dresser/duckdns.curl 2>&1)
[ "$reponse" = "OK" ] && exit 0
logger -t report-dresser-duckdns "échec de la mise à jour DuckDNS : ${reponse:-réponse vide}"
exit 1
MAJ
      chmod 755 /usr/local/sbin/report-dresser-duckdns
      printf '%s\n' "# Report-dresser : mise à jour de l'adresse IP DuckDNS toutes les 5 minutes" \
        '*/5 * * * * root /usr/local/sbin/report-dresser-duckdns >/dev/null 2>&1' > /etc/cron.d/report-dresser-duckdns
      if /usr/local/sbin/report-dresser-duckdns; then
        echo "Adresse IP à jour chez DuckDNS ; elle sera vérifiée toutes les 5 minutes."
      else
        echo "Attention : DuckDNS a refusé la mise à jour. Vérifiez le nom et le jeton, puis :"
        echo "  sudo rm $CONF/duckdns.curl && sudo bash $0"
      fi
      command -v cron >/dev/null 2>&1 || echo "Attention : cron est absent, la mise à jour automatique ne tournera pas."
    else
      echo "Mise à jour automatique non configurée : l'adresse IP saisie sur duckdns.org doit rester la bonne."
    fi ;;
  *)
    echo "Rien à faire ici : $DOMAIN doit pointer vers l'adresse IP publique de ce serveur (DNS)." ;;
esac

echo "==> 6/6 Démarrage (la première fois : quelques minutes, davantage sur un Raspberry Pi)"
cd "$DEPLOY"
if [ -n "$MODELE" ]; then
  # conteneur et volume de données créés sans démarrer, pour que le modèle soit là au premier démarrage
  docker compose create --build app >/dev/null
  COPIE="$(mktemp)"
  install -m 644 "$MODELE" "$COPIE"
  docker compose cp "$COPIE" app:/data/modele-reference.xlsm
  rm -f "$COPIE"
  echo "Modèle de référence installé : $(basename "$MODELE")"
fi
docker compose up -d --build
docker image prune -f >/dev/null

echo
echo "Report-dresser est démarré : https://$DOMAIN"
IP_LOCALE="$(hostname -I 2>/dev/null | awk '{ print $1 }' || true)"
case "$IP_LOCALE" in
  10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*)
    echo "Serveur derrière une box : redirigez les ports 80 et 443 de la box vers $IP_LOCALE (voir DEPLOIEMENT.md)." ;;
esac
echo "Première installation : le code à saisir sur le site est :"
sleep 5
docker compose logs app 2>/dev/null | grep -o "code d'installation = .*" | tail -1 || echo "(pas de code : l'installation a déjà été faite)"
