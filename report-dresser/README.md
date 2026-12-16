# Report-dresser

Application web de gestion des vérifications de **dispositifs de conversion de volume de gaz (DCVG)** :
elle reprend le classeur « Logiciel VP VPe DCVG » (saisie, contrôles, calcul d'incertitude, rapport,
constat, fiches annexes) et y ajoute des comptes utilisateurs, un historique consultable et une GMAO
légère (parc d'appareils, échéances).

## Fonctions

| Domaine | Ce que fait l'application |
|---|---|
| Saisie | Formulaire en 16 sections calqué sur la feuille « Saisie » : listes déroulantes avec recherche (listes du classeur, **clients et appareils déjà connus**, client choisi dans une liste fermée — **GRDF** par défaut, modifiable par un administrateur dans « Clients & sites » : choisir un DCVG reprend son identification, son client et son site), dates, relevés de pression et de température (11 + 11), index avant/après, documents annexes. Calcul **en direct** : n° de document, erreur, tolérance, incertitude, sanction, contrôles (OK / REFUS / ANOMALIE…). Enregistrement automatique du brouillon. |
| Calculs | Moteur unique (`shared/calc.js`) utilisé par le navigateur et le serveur, qui reproduit les formules des feuilles « Saisie » et « Incert » (sémantique Excel : cellules vides, erreurs `#N/A`/`#VALUE!`, RECHERCHEV approchée, EDATE, PENTE/ORDONNEE…). |
| Documents | Rapport FOR SCE 019, Constat FOR SCE 020, fiche mouvement GRDF, courrier d'anomalies FOR SCE 022, fiche d'ajournement FOR SCE 119, fiche d'intervention GRT, note de calcul d'incertitude. Impression / PDF au format A4, ajusté à une page. |
| Export Excel | Pour chaque rapport, le classeur d'origine est régénéré : mêmes feuilles, formules, mises en page, images et macros ; les saisies sont écrites dans « Saisie », la ligne du rapport dans « Données » et Excel recalcule tout à l'ouverture. Export de la base complète (tous les rapports validés) pour les responsables. |
| Cycle de vie | Brouillon → validé (figé, signé, date d'émission) → nouvelle version « annule et remplace » ; annulation motivée par un responsable. Numéro de document unique parmi les rapports validés. |
| GMAO | Fiche par appareil (DCVG ou compteur) : identification, historique, courbe d'erreur ± incertitude, prochaine VPE (+12 mois) et prochaine VP compteur, alertes à 60 jours. Recherche par n° de série, client, site ou n° de rapport. |
| Comptes | Rôles **technicien**, **responsable**, **administrateur** ; mot de passe provisoire à changer à la première connexion ; signature dessinée ou importée ; journal d'activité. |
| Connexion | Double authentification (codes à 6 chiffres d'une application type Microsoft Authenticator, codes de secours), facultative ou imposée ; connexion avec les comptes Microsoft de l'entreprise (Entra ID). |
| Photos | Photos et PDF joints au rapport (plaque, plombs, installation…) : prise de vue directe sur téléphone, réduction automatique avant envoi, galerie dans le rapport. |
| PDF & mail | PDF généré par le serveur (une page A4 par document) et envoi au client depuis le rapport ou à la validation ; adresses mémorisées par client ; historique des envois. |
| Rappels | Mail quotidien des nouvelles échéances (VPE DCVG, VP compteur, certificats d'étalonnage, validité des moyens) aux responsables et aux techniciens concernés. |
| Étalons | Historique des certificats d'étalonnage avec fichier joint, alerte 45 jours avant l'échéance, mise à jour des références utilisées dans les rapports. |
| Hors ligne | L'interface reste utilisable sans réseau : un nouveau rapport saisi sur le terrain est gardé sur l'appareil puis envoyé automatiquement au retour de la connexion. |
| Sauvegardes | Sauvegarde automatique chaque nuit avec **test de restauration**, rotation, téléchargement, restauration en une commande. |

## Tester sans serveur (GitHub Codespaces)

[![Ouvrir dans GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/AURAPEPT/bilal/tree/claude/gracious-pascal-yphy7h)

1. Ouvrez le lien ci-dessus (connecté à GitHub) puis **Create codespace**. La première création prend
   quelques minutes (installation, puis Chromium pour les PDF).
2. L'application démarre seule et s'ouvre dans un nouvel onglet. Si l'onglet ne s'ouvre pas :
   onglet **Ports** en bas, ligne « Report-dresser », icône globe.
3. Le **code d'installation** s'affiche dans le terminal « report-dresser » : créez le compte
   administrateur, puis importez le classeur Excel dans **Administration › Modèle Excel**.

Le lien de l'application est **privé** (accessible seulement à votre compte GitHub) ; les données
saisies restent dans le codespace et ne sont pas envoyées sur le dépôt (`data/` et `*.xlsm` sont
exclus). Arrêtez ou supprimez le codespace depuis https://github.com/codespaces après le test : le
quota gratuit d'un compte personnel est de 120 h de calcul par mois, consommées 2 fois plus vite avec
la machine de base à 2 cœurs. L'envoi de mails et la connexion Microsoft ne sont pas configurés dans
ce mode de test.

## Version test en ligne (GitHub Pages, sans serveur)

Lien : **https://aurapept.github.io/bilal/report-dresser/**

Une version de démonstration qui s'ouvre dans un navigateur récent, sans installation (testée avec
Chromium, le moteur de Chrome et Edge ; Firefox et Safari récents devraient convenir mais n'ont pas été testés).
Le code du serveur (`server/`) y tourne **dans la page** : base SQLite en WebAssembly (sql.js),
fichiers et session enregistrés dans le navigateur (IndexedDB). Les calculs et l'export Excel sont
donc ceux de la vraie application (sur un rapport de contrôle, le fichier Excel exporté est identique
à celui du serveur).

Pour tester : créez le compte administrateur (pas de code d'installation), puis importez le classeur
dans **Administration › Modèle Excel**. Le bandeau « Données de test » permet d'exporter ses données
(.zip), de les réimporter (par exemple sur un autre ordinateur) ou de tout effacer.

Limites de cette version :
- les données restent **dans le navigateur de chaque testeur** : rien n'est partagé entre testeurs
  ni sauvegardé ailleurs (vider les données du site les efface) ;
- les comptes et mots de passe ne protègent rien (tout est dans le navigateur) : utilisez des mots de
  passe de test ;
- pas d'envoi de mail, de rappels, de PDF serveur (utilisez **Imprimer** › Enregistrer en PDF), de
  double authentification, de connexion Microsoft ni de sauvegardes serveur ;
- le classeur importé par un testeur reste sur son ordinateur ; il n'est jamais publié.

Fabriquer et publier la version test :

```bash
npm ci
npm run build:static              # -> dist-static/ (aucune donnée, aucun classeur)
```

puis copier le contenu de `dist-static/` dans le dossier `report-dresser/` de la branche publiée par
GitHub Pages (`aurapept`). Les fichiers du dossier `static/` remplacent, pour le navigateur, les
modules Node utilisés par le serveur (express, node:sqlite, node:fs, node:crypto).

## Installation

Prérequis : **Node.js 22.13 ou plus récent** (la base utilise le module intégré `node:sqlite`, aucune
dépendance native à compiler).

```bash
cd report-dresser
npm ci
npm start                 # http://localhost:3000
```

Au premier démarrage, la console affiche un **code d'installation** : ouvrez l'application, saisissez
ce code et créez le compte administrateur. Puis, dans **Administration › Modèle Excel**, déposez le
classeur `Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm` : les listes, les références des étalons et les
logos sont importés, et le classeur sert de gabarit pour les exports.

Variables d'environnement :

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3000` | Port HTTP |
| `HOST` | `0.0.0.0` | Adresse d'écoute |
| `DATA_DIR` | `./data` | Dossier des données : base `report-dresser.db`, `template.xlsm`, logos |
| `SESSION_IDLE_HOURS` | `12` | Déconnexion automatique après ce nombre d'heures sans activité (session de 7 jours au plus) |
| `PUBLIC_URL` | — | Adresse publique du site (ex. `https://report.dresser.fr`) : liens des mails, connexion Microsoft |
| `APP_SECRET_KEY` | fichier `DATA_DIR/secret.key` | Clé qui chiffre les secrets de double authentification en base (générée automatiquement sinon) |
| `SMTP_URL` | — | Serveur d'envoi, ex. `smtp://utilisateur:motdepasse@smtp.office365.com:587` (sans lui : pas de mails) |
| `MAIL_FROM` | — | Expéditeur, ex. `Report-dresser <rapports@dresser.fr>` |
| `REMINDER_HOUR` | `7` | Heure d'envoi des rappels d'échéances (à activer dans Administration › Mails & rappels) |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | — | Connexion Microsoft (voir ci-dessous) |
| `OIDC_LABEL` | `Se connecter avec Microsoft` | Texte du bouton |
| `OIDC_AUTO_CREATE` | — | `technicien` : crée automatiquement un compte technicien à la première connexion Microsoft (sinon l'adresse doit déjà exister) |
| `BACKUP_DIR` | `DATA_DIR/backups` | Dossier des sauvegardes — idéalement un autre disque ou un partage réseau |
| `BACKUP_KEEP` | `14` | Nombre de sauvegardes conservées |
| `BACKUP_HOUR` | `2` | Heure de la sauvegarde automatique (`BACKUP_DISABLED=1` pour la couper) |
| `CHROMIUM_PATH` | détection automatique | Navigateur Chromium utilisé pour fabriquer les PDF (déjà inclus dans l'image Docker) |
| `INTERNAL_URL` | `http://127.0.0.1:PORT` | Adresse à laquelle le serveur se joint lui-même pour fabriquer les PDF |
| `TRUST_PROXY` | `loopback` | Reverse-proxy dont on accepte l'en-tête `X-Forwarded-For` (adresse IP réelle des visiteurs). Derrière Caddy dans Docker : `loopback,uniquelocal` (déjà réglé dans `deploy/`) |

### Connexion Microsoft (Entra ID)

1. Portail Azure › **Microsoft Entra ID › Inscriptions d'applications › Nouvelle inscription** :
   type « Web », URI de redirection `https://<votre-site>/api/auth/oidc/callback`.
2. Dans **Certificats et secrets**, créez un secret client.
3. Définissez `OIDC_ISSUER=https://login.microsoftonline.com/<ID du tenant>/v2.0`, `OIDC_CLIENT_ID`,
   `OIDC_CLIENT_SECRET` et `PUBLIC_URL`, puis redémarrez.
4. Renseignez l'adresse mail Microsoft de chaque utilisateur dans **Administration › Utilisateurs** :
   à la première connexion, le compte Microsoft est associé au compte Report-dresser qui a cette adresse.

Le protocole est OpenID Connect standard (code + PKCE, signature du jeton vérifiée) : un autre
fournisseur (Google Workspace, Okta…) fonctionne de la même façon.

### Sauvegarde et restauration

Chaque nuit, la base, le classeur modèle, les logos et la clé `secret.key` sont copiés dans `BACKUP_DIR`,
puis la copie est **rouverte et contrôlée** (intégrité SQLite, mêmes nombres de rapports, comptes,
pièces jointes, certificats). Le résultat est visible dans **Administration › Sauvegardes** et un échec
est inscrit au journal. Une sauvegarde contient toutes les données : stockez-la en lieu sûr.

Restauration (serveur arrêté) :

```bash
npm run restore                       # liste les sauvegardes
npm run restore -- 2026-12-15_020000  # restaure ; l'ancienne base est conservée à côté (.avant-restauration-…)
```
### Docker

Pour un serveur de production, utilisez plutôt le kit `deploy/` (application + HTTPS automatique) :
voir **[DEPLOIEMENT.md](DEPLOIEMENT.md)**. Pour un essai rapide :

```bash
docker build -t report-dresser .
docker run -d -p 3000:3000 -v report-dresser-data:/data --name report-dresser report-dresser
docker logs report-dresser   # code d'installation
```

### Mise en production

Le guide pas à pas pour un VPS (Ubuntu 24.04, Docker, Caddy, sauvegardes) est dans
**[DEPLOIEMENT.md](DEPLOIEMENT.md)** ; le script `deploy/installer-serveur.sh` fait l'installation.

- Placez l'application derrière un reverse-proxy HTTPS (nginx, Caddy, IIS…) : le cookie de session
  est marqué `Secure` dès que la requête arrive en HTTPS.
- Faites pointer `BACKUP_DIR` vers un autre disque, ou copiez régulièrement les sauvegardes ailleurs.
- Le dossier `data/` et les fichiers `.xlsm` sont exclus du dépôt Git : **ne les commitez jamais**,
  ils contiennent des données de l'entreprise et des clients.

## Sécurité

- Mots de passe hachés (scrypt), 10 caractères minimum avec lettres et chiffres ; mot de passe provisoire
  à changer obligatoirement (bloqué aussi côté serveur).
- Session dans un cookie `HttpOnly` / `SameSite=Strict`, jeton anti-CSRF sur chaque modification,
  expiration après inactivité, déconnexion des autres sessions au changement de mot de passe.
- Limitation des tentatives de connexion (par compte et par adresse IP), échecs inscrits au journal.
- En-têtes : CSP stricte (aucun script externe), anti-iframe, HSTS en HTTPS, `Cache-Control: no-store`
  sur l'API.
- Droits vérifiés sur le serveur pour chaque rapport ; rapports validés non modifiables.
- Import du classeur réservé aux administrateurs, avec contrôle de la taille décompressée.
- Double authentification TOTP (RFC 6238) avec anti-rejeu ; secrets chiffrés en base (AES-256-GCM),
  codes de secours conservés hachés ; 5 essais au plus par connexion.
- Pièces jointes : type vérifié sur le contenu du fichier (JPEG, PNG, WebP, PDF), 10 Mo maximum,
  servies avec `nosniff` et une CSP `sandbox`.
- Mode hors ligne : seules l'interface et la dernière configuration sont gardées sur l'appareil ;
  les brouillons non envoyés y restent jusqu'à leur synchronisation et sont effacés à la déconnexion.

## Tests

```bash
REPORT_DRESSER_TEMPLATE=/chemin/vers/Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm npm test
```

- `test/excel-parity.test.js` compare le moteur de calcul aux valeurs **calculées par Excel et
  enregistrées dans le classeur** (feuilles Saisie et Incert, et un rapport de la feuille Données).
- `test/app.test.js` déroule l'API : installation, droits, création, validation, doublon de numéro,
  export Excel, nouvelle version, GMAO, visibilité entre techniciens, annulation, export de la base.
- `test/features.test.js` : double authentification (vecteurs RFC 6238, codes de secours, politique),
  connexion Microsoft contre un fournisseur OIDC simulé (jeton signé, émetteur falsifié, état rejoué),
  pièces jointes, certificats, rappels, PDF (si Chromium est présent), envoi par mail (transport
  simulé), sauvegarde, rotation et restauration.

Sans le classeur, seules les étapes qui n'en ont pas besoin sont exécutées.

## Organisation du code

```
server/    API Express, authentification, base SQLite, import/export du classeur (.xlsm)
shared/    schéma des champs (cellules de « Saisie » / colonnes de « Données ») et moteur de calcul
public/    interface (JavaScript natif, sans framework ni étape de build)
static/    équivalents navigateur des modules Node pour la version test (GitHub Pages)
scripts/   restauration d'une sauvegarde, fabrication de la version test
deploy/    mise en production sur un VPS : Docker Compose, Caddy (HTTPS), script d'installation
test/      tests node:test
```

## Limites connues

- La correspondance avec Excel est vérifiée sur les cas du classeur fourni ; un écart reste possible
  sur des combinaisons jamais rencontrées. Contrôlez quelques rapports en ouvrant l'export Excel.
- Un DCVG de conversion **T** nécessite l'altitude du site pour le calcul d'incertitude (comme dans
  le classeur).
- Les macros VBA ne sont pas exécutées par l'application ; elles restent présentes dans les fichiers
  exportés.
