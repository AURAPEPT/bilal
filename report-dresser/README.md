# Report-dresser

Application web de gestion des vérifications de **dispositifs de conversion de volume de gaz (DCVG)** :
elle reprend le classeur « Logiciel VP VPe DCVG » (saisie, contrôles, calcul d'incertitude, rapport,
constat, fiches annexes) et y ajoute des comptes utilisateurs, un historique consultable et une GMAO
légère (parc d'appareils, échéances).

## Fonctions

| Domaine | Ce que fait l'application |
|---|---|
| Saisie | Formulaire en 16 sections calqué sur la feuille « Saisie » : listes déroulantes avec recherche (listes du classeur, **clients et appareils déjà connus**, client choisi dans une liste fermée — **GRDF** par défaut, modifiable par un administrateur dans « Clients & sites » : choisir un DCVG reprend son identification, son client et son site), dates, relevés de pression et de température (11 + 11), index avant/après, documents annexes, **signature du client** sur l'écran (facultative, reprise sur la fiche mouvement GRDF ; case « Client absent pendant l'intervention » s'il n'était pas là, la fiche porte alors cette mention). Calcul **en direct** : n° de document, erreur, tolérance, incertitude, sanction, contrôles (OK / REFUS / ANOMALIE…). Enregistrement automatique du brouillon. |
| Calculs | Moteur unique (`shared/calc.js`) utilisé par le navigateur et le serveur, qui reproduit les formules des feuilles « Saisie » et « Incert » (sémantique Excel : cellules vides, erreurs `#N/A`/`#VALUE!`, RECHERCHEV approchée, EDATE, PENTE/ORDONNEE…). |
| Documents | Rapport FOR SCE 019, Constat FOR SCE 020, fiche mouvement GRDF, courrier d'anomalies FOR SCE 022, fiche d'ajournement FOR SCE 119, fiche d'intervention GRT, note de calcul d'incertitude. Impression / PDF au format A4, ajusté à une page. |
| Export Excel | Pour chaque rapport, le classeur d'origine est régénéré : mêmes feuilles, formules, mises en page, images et macros ; les saisies sont écrites dans « Saisie », la ligne du rapport dans « Données » et Excel recalcule tout à l'ouverture. Export de la base complète (tous les rapports validés) pour les responsables. |
| Cycle de vie | Brouillon → validé (figé, signé, date d'émission) → nouvelle version « annule et remplace » ; annulation motivée par un responsable. Numéro de document unique parmi les rapports validés. |
| Tournées | Import du **fichier Excel (.xlsx/.xlsm) ou CSV des interventions** : colonnes reconnues automatiquement (n° GI, poste, adresse, code postal, commune, date, heure de RDV, durée d'intervention, n° de série, type, client, contact, remarque, coordonnées GPS) et modifiables. Les postes sont placés sur une **carte** (fonds IGN) ; **ordre de passage calculé par la route** (temps de trajet et kilomètres en voiture, service d'itinéraire de l'IGN) : au choix le moins de km sans rallonger le trajet de plus de 5 % (par défaut), le plus rapide ou le plus court ; ordre **optimal exact jusqu'à 15 arrêts** (au-delà, recherche approchée) ; départ de ma position ou d'une adresse, aller simple ou retour ; trajet tracé sur les routes, km et minutes entre chaque poste, **heures d'arrivée et de départ estimées** (heure de départ réglable ; temps d'intervention de 45 min par défaut, réglable **par type d'intervention** et **par poste**) ; **heures de rendez-vous respectées** par l'ordre proposé (en avance : attente de l'heure prévue ; rendez-vous impossible à tenir signalé) ; **impression de la feuille de route d'une journée** (plan de tournée : ordre, n° GI, arrivée, temps d'intervention, départ, poste, appareil, client, trajets, case « fait », carte en option ; « Enregistrer en PDF » depuis la fenêtre d'impression) ; ordre **modifiable** (flèches, glisser-déposer) ; découpage facultatif en journées (coupes au meilleur endroit) ; filtre par date ; boutons **Waze** et **Google Maps** sur chaque arrêt ; arrêts « faits » ; **« Commencer le rapport »** depuis une intervention : n° GI (champ « Identification point de comptage »), n° de série, client, adresse et type (s'il est sans ambiguïté) pré-remplis, fiche de l'appareil reprise de son dernier rapport ; à la **validation du rapport, l'intervention est cochée « faite »** et le n° du rapport s'affiche sur le poste ; export CSV. |
| Tableau de bord | Carte **« Prochaine intervention »** tirée des tournées de la personne : jour (aujourd'hui, demain…), heure de RDV, n° GI, poste, adresse, durée sur place, rang dans la journée ; boutons **Waze**, **Google Maps**, **Commencer le rapport** (rattaché à l'intervention, fiche de l'appareil reprise) et **Voir la tournée** (ouverte sur cette journée). Rappel des interventions des jours passés non cochées « faite ». Rien ne s'affiche sans intervention datée à venir. Puis les chiffres du mois, l'activité, les échéances et les derniers rapports. |
| Planification | Réservée aux responsables. Import du **fichier des interventions prévues** (par exemple celles de l'année) : **répartition automatique entre les techniciens et dates de passage**. Chaque technicien a un point de départ, des jours travaillés, une durée de journée (trajets compris) et des absences ; jours fériés exclus. La date du fichier est au choix une **échéance** (à faire au plus tard ce jour-là, au plus tôt N jours avant ; une échéance au mois, « 03/2027 », « mars 2027 » ou une cellule Excel au format mois, veut dire « dans le mois »), une date souhaitée (± tolérance) ou une date imposée ; si le fichier a plusieurs colonnes de dates, l'échéance ou la date prévue est prise de préférence (une « dernière visite » ou « mise en service » ne l'est jamais d'office) ; une heure de RDV fixe le jour ; une colonne « Technicien » impose l'attribution. Répartition **par secteur** (le plus proche ; un autre aide si le premier est saturé) ou à charge équilibrée ; rythme **réparti** sur la période (journées remplies, étalées) ou au plus tôt ; nombre maximal d'interventions par jour. Résultat : tableau par technicien et par mois, carte, détail des journées, interventions non programmées avec la raison. Puis **une tournée par technicien** (datée, elle s'ouvre sur la prochaine journée) et **un fichier par technicien** (à importer dans « Tournées » sur son téléphone), ou tout exporter. Exports de GMAO reconnus tels quels : **DLV** (celle du convertisseur / DCVG avant celle du compteur), **PCE** = n° GI, « N° rue » + « Rue », coordonnées « X / Y » en degrés, jusqu'à 120 colonnes ; les lignes **déjà clôturées** (statut CLOT, TCLO…), **annulées** ou à **contrat inactif** sont écartées (listées à part, option pour les programmer quand même). Les interventions en retard passent au plus tôt, après celles encore faisables avant leur échéance ; sans jour travaillé possible avant l'échéance (jour férié en début de période, absence), au plus tôt après, signalées. Trajets estimés à vol d'oiseau × 1,3 (20 premiers km à 50 km/h, au-delà à 90 km/h, réglables) pour la répartition ; l'ordre et les temps par la route sont calculés ensuite dans chaque tournée. |
| Report d'intervention | « Reporter » une intervention non faite (ou toutes celles de la journée) : motif, nouvelle date ou « à reprogrammer » ; ordre de la nouvelle journée recalculé, trace du report gardée. Échéance dépassée, week-end et jour férié signalés. |
| Bilan de la journée | Menu « Plus » d'une tournée : interventions faites, reportées (avec le motif) et non faites, rapports validés, kilomètres calculés ou relevés au compteur, observations ; feuille A4 à imprimer ou texte à partager. |
| Avancement de l'année | Page `/avancement` (depuis « Tournées ») : interventions faites, en retard et à faire, par mois et par technicien, export CSV. Un technicien voit ses tournées, un responsable toutes. Une même liste présente dans deux tournées est signalée. |
| Tournée depuis les échéances | « Appareils » › « Préparer une tournée » : appareils dont la VPE du DCVG ou du compteur arrive à échéance (calculée d'après les rapports enregistrés), adresse, position et contact repris de la dernière tournée connue ; ceux déjà dans une tournée sont signalés. |
| GMAO | Fiche par appareil (DCVG ou compteur) : identification, historique, courbe d'erreur ± incertitude, prochaine VPE (+12 mois) et prochaine VPE compteur, alertes à 60 jours. Recherche par n° de série, client, site ou n° de rapport. |
| Comptes | Rôles **technicien**, **responsable**, **administrateur**. L'administrateur crée chaque compte avec l'**adresse mail** de la personne ; elle choisit elle-même son mot de passe grâce à un **code à 6 chiffres reçu par mail** (« Première connexion ou mot de passe oublié ? »). Signature dessinée ou importée ; journal d'activité. |
| Connexion | Adresse mail + mot de passe ; double authentification (codes à 6 chiffres d'une application type Google Authenticator, codes de secours), facultative ou imposée. |
| Photos | Photos et PDF joints au rapport (plaque, plombs, installation…) : prise de vue directe sur téléphone, réduction automatique avant envoi, galerie dans le rapport. |
| PDF & mail | PDF généré par le serveur (une page A4 par document) et envoi au client depuis le rapport ou à la validation ; adresses mémorisées par client ; historique des envois. |
| Rappels | Mail quotidien des nouvelles échéances (VPE DCVG, VPE compteur, certificats d'étalonnage, validité des moyens) aux responsables et aux techniciens concernés. |
| Étalons | Historique des certificats d'étalonnage avec fichier joint, alerte 45 jours avant l'échéance, mise à jour des références utilisées dans les rapports. |
| Hors ligne | L'interface reste utilisable sans réseau : un nouveau rapport saisi sur le terrain est gardé sur l'appareil puis envoyé automatiquement au retour de la connexion. |
| Application | S'installe comme une application sur téléphone, tablette ou PC (icône sur l'écran d'accueil, plein écran) depuis le bouton « Installer l'application », sans magasin d'applications. |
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
la machine de base à 2 cœurs. L'envoi de mails n'est pas configuré dans ce mode de test : pour donner
un mot de passe à un compte de test, utilisez le dépannage « mot de passe provisoire » dans
**Administration › Utilisateurs › Modifier**.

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
(.zip), de les réimporter (par exemple sur un autre ordinateur) ou de tout effacer. Tant qu'il y a des rapports ou
des tournées, un **rappel de sauvegarde** s'affiche si aucun export n'a été fait depuis 7 jours.

Limites de cette version :
- les données restent **dans le navigateur de chaque testeur** : rien n'est partagé entre testeurs
  ni sauvegardé ailleurs (vider les données du site les efface) ;
- les comptes et mots de passe ne protègent rien (tout est dans le navigateur) : utilisez des mots de
  passe de test ;
- pas d'envoi de mail, de rappels, de PDF serveur (utilisez **Imprimer** › Enregistrer en PDF), de
  double authentification ni de sauvegardes serveur ;
- « Première connexion ou mot de passe oublié ? » fonctionne, mais le code s'affiche à l'écran au lieu
  d'être envoyé par mail ;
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
| `PUBLIC_URL` | — | Adresse publique du site (ex. `https://report.dresser.fr`) : liens dans les mails |
| `APP_SECRET_KEY` | fichier `DATA_DIR/secret.key` | Clé qui chiffre les secrets de double authentification en base (générée automatiquement sinon) |
| `SMTP_URL` | — | Serveur d'envoi, ex. `smtp://utilisateur:motdepasse@smtp.office365.com:587`. **Indispensable** pour que les utilisateurs reçoivent le code qui leur permet de créer leur mot de passe |
| `MAIL_FROM` | — | Expéditeur, ex. `Report-dresser <rapports@dresser.fr>` |
| `REMINDER_HOUR` | `7` | Heure d'envoi des rappels d'échéances (à activer dans Administration › Mails & rappels) |
| `BACKUP_DIR` | `DATA_DIR/backups` | Dossier des sauvegardes — idéalement un autre disque ou un partage réseau |
| `BACKUP_KEEP` | `14` | Nombre de sauvegardes conservées |
| `BACKUP_HOUR` | `2` | Heure de la sauvegarde automatique (`BACKUP_DISABLED=1` pour la couper) |
| `CHROMIUM_PATH` | détection automatique | Navigateur Chromium utilisé pour fabriquer les PDF (déjà inclus dans l'image Docker) |
| `INTERNAL_URL` | `http://127.0.0.1:PORT` | Adresse à laquelle le serveur se joint lui-même pour fabriquer les PDF |
| `TRUST_PROXY` | `loopback` | Reverse-proxy dont on accepte l'en-tête `X-Forwarded-For` (adresse IP réelle des visiteurs). Derrière Caddy dans Docker : `loopback,uniquelocal` (déjà réglé dans `deploy/`) |

### Comptes et mots de passe

1. L'administrateur crée le compte dans **Administration › Utilisateurs › Nouvel utilisateur** : nom,
   nom imprimé, **adresse mail**, rôle. Aucun mot de passe n'est saisi : le compte est « En attente ».
2. La personne ouvre le site, clique sur **« Première connexion ou mot de passe oublié ? »** et saisit
   son adresse mail.
3. Elle reçoit un **code à 6 chiffres** (valable 15 minutes, une seule utilisation, 5 essais au plus),
   le saisit avec le mot de passe de son choix, puis se connecte avec son adresse mail.

Le même parcours sert en cas d'oubli. L'envoi de mails (`SMTP_URL`) doit donc être configuré avant
d'ouvrir les comptes. En dépannage (mails en panne), l'administrateur peut définir un mot de passe
provisoire dans la fiche de l'utilisateur ; il devra être changé à la connexion.

Seul un administrateur peut modifier l'adresse mail d'un compte. Les comptes créés avant ce
fonctionnement gardent leur identifiant, qui reste accepté à la connexion à côté de l'adresse mail.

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

Le guide pas à pas pour un VPS (Ubuntu 24.04, Docker, Caddy, sauvegardes) ou pour un serveur à vous,
par exemple chez vous (Debian, Raspberry Pi OS 64 bits, adresse DuckDNS mise à jour toute seule), est dans
**[DEPLOIEMENT.md](DEPLOIEMENT.md)** ; le script `deploy/installer-serveur.sh` fait l'installation.

- Placez l'application derrière un reverse-proxy HTTPS (nginx, Caddy, IIS…) : le cookie de session
  est marqué `Secure` dès que la requête arrive en HTTPS.
- Faites pointer `BACKUP_DIR` vers un autre disque, ou copiez régulièrement les sauvegardes ailleurs.
- Le dossier `data/` et les fichiers `.xlsm` sont exclus du dépôt Git : **ne les commitez jamais**,
  ils contiennent des données de l'entreprise et des clients.

## Sécurité

- Mots de passe hachés (scrypt), 10 caractères minimum avec lettres et chiffres ; chacun choisit le sien,
  l'administrateur ne le connaît jamais.
- Code « mot de passe oublié » : 6 chiffres tirés au hasard, seule son empreinte (HMAC) est gardée en
  base ; valable 15 minutes, une seule fois, annulé après 5 codes faux ; un code par minute et 5 par
  heure au plus pour une adresse ; même réponse que l'adresse existe ou non ; toutes les sessions du
  compte sont fermées quand le mot de passe change.
- Session dans un cookie `HttpOnly` / `SameSite=Strict`, jeton anti-CSRF sur chaque modification,
  expiration après inactivité, déconnexion des autres sessions au changement de mot de passe.
- Limitation des tentatives de connexion (par compte et par adresse IP), échecs inscrits au journal.
- En-têtes : CSP stricte (aucun script externe), anti-iframe, HSTS en HTTPS, `Cache-Control: no-store`
  sur l'API. Seule exception : les tuiles de carte, le géocodage et le calcul d'itinéraire de l'IGN
  (`https://data.geopf.fr`, Géoplateforme, service public sans clé) pour les tournées.
- Tournées : seules les **adresses** (adresse, code postal, commune ou nom du poste) sont envoyées au
  service de géocodage de l'IGN pour placer les postes ; les lignes avec coordonnées GPS ne le sont pas.
  Pour les temps de trajet, seules les **positions** (latitude, longitude) sont envoyées au service
  d'itinéraire de l'IGN ; les trajets déjà calculés sont gardés pour la session du navigateur.
  Une tournée n'est visible que par son auteur (et les responsables).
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
  comptes créés par adresse mail et code « mot de passe oublié » (code faux, expiré, réutilisé, annulé
  après 5 erreurs, adresse inconnue, changement d'adresse),
  pièces jointes, certificats, rappels, PDF (si Chromium est présent), envoi par mail (transport
  simulé), sauvegarde, rotation et restauration.

- `test/tour.test.js` : tournées — colonnes reconnues, dates Excel, coordonnées, fichiers Excel et CSV
  (Windows-1252), ordre de passage (optimum exact vérifié par énumération, temps asymétriques,
  aller-retour), compromis temps / km, découpage en journées, requêtes d'itinéraire enchaînées,
  heures d'arrivée, durées par type et par poste, ordre avec heures de rendez-vous, API et droits.
- `test/tour.test.js` (fin) : prochaine intervention du tableau de bord — ordre par date puis par tournée,
  interventions faites ou non datées ignorées, jours passés non faits, durée sur place par type.
- `test/planning.test.js` : programmation annuelle — Pâques et jours fériés, absences, fenêtres de dates
  (échéance au jour ou au mois, date imposée, RDV), choix de la colonne d'échéance, cellules Excel au format mois,
  export de GMAO (DLV, PCE, n° de rue, X/Y, lignes clôturées ou inactives), retards, vitesse selon la distance, secteurs et charge équilibrée, technicien saturé, journées pleines
  ou réparties, limite par jour, non programmées et raisons, 2 000 interventions.
- `test/link.test.js` : rapport commencé depuis une tournée (rattachement, validation → intervention
  faite, nouvelle version, annulation, suppression, droits) et contrôle de la signature du client et de la mention « client absent ».

Sans le classeur, seules les étapes qui n'en ont pas besoin sont exécutées.

## Organisation du code

```
server/    API Express, authentification, base SQLite, import/export du classeur (.xlsm)
shared/    schéma des champs (cellules de « Saisie » / colonnes de « Données ») et moteur de calcul
public/    interface (JavaScript natif, sans framework ni étape de build)
static/    équivalents navigateur des modules Node pour la version test (GitHub Pages)
scripts/   restauration d'une sauvegarde, fabrication de la version test
deploy/    mise en production (VPS ou serveur à vous) : Docker Compose, Caddy (HTTPS), script d'installation
test/      tests node:test
```

## Limites connues

- La correspondance avec Excel est vérifiée sur les cas du classeur fourni ; un écart reste possible
  sur des combinaisons jamais rencontrées. Contrôlez quelques rapports en ouvrant l'export Excel.
- Un DCVG de conversion **T** nécessite l'altitude du site pour le calcul d'incertitude (comme dans
  le classeur).
- Temps sur place : 45 min par intervention et 60 min pour une mise en service (MES), modifiables par défaut, par
  type ou poste par poste ; une durée donnée dans le fichier passe avant.
- Tournées : les temps de trajet sont ceux du service d'itinéraire de l'IGN (vitesses moyennes par
  type de route, **sans trafic en temps réel** ; Waze et Google Maps en tiennent compte pendant le guidage). Le calcul
  par la route se fait jusqu'à 24 arrêts par journée (au-delà, ou sans réseau : à vol d'oiseau). Les
  heures de rendez-vous du fichier ne sont pas imposées au calcul (un dépassement est signalé).
  Waze ne reçoit qu'une destination à la fois. Google Maps reçoit tous les arrêts restants de la
  journée, dans l'ordre, et le retour au départ si l'aller-retour est coché : 10 arrêts au plus par envoi
  (relancer ensuite pour la suite), 4 si Google Maps s'ouvre dans le navigateur du téléphone au lieu de
  l'application (limite de Google). La carte a besoin d'internet (les fonds de carte ne
  sont pas gardés hors ligne). Les anciens fichiers .xls doivent être enregistrés en .xlsx.
- Les macros VBA ne sont pas exécutées par l'application ; elles restent présentes dans les fichiers
  exportés.
