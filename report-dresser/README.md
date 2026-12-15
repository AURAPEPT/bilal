# Report-dresser

Application web de gestion des vérifications de **dispositifs de conversion de volume de gaz (DCVG)** :
elle reprend le classeur « Logiciel VP VPe DCVG » (saisie, contrôles, calcul d'incertitude, rapport,
constat, fiches annexes) et y ajoute des comptes utilisateurs, un historique consultable et une GMAO
légère (parc d'appareils, échéances).

## Fonctions

| Domaine | Ce que fait l'application |
|---|---|
| Saisie | Formulaire en 16 sections calqué sur la feuille « Saisie » : listes déroulantes, dates, relevés de pression et de température (11 + 11), index avant/après, documents annexes. Calcul **en direct** : n° de document, erreur, tolérance, incertitude, sanction, contrôles (OK / REFUS / ANOMALIE…). Enregistrement automatique du brouillon. |
| Calculs | Moteur unique (`shared/calc.js`) utilisé par le navigateur et le serveur, qui reproduit les formules des feuilles « Saisie » et « Incert » (sémantique Excel : cellules vides, erreurs `#N/A`/`#VALUE!`, RECHERCHEV approchée, EDATE, PENTE/ORDONNEE…). |
| Documents | Rapport FOR SCE 019, Constat FOR SCE 020, fiche mouvement GRDF, courrier d'anomalies FOR SCE 022, fiche d'ajournement FOR SCE 119, fiche d'intervention GRT, note de calcul d'incertitude. Impression / PDF au format A4, ajusté à une page. |
| Export Excel | Pour chaque rapport, le classeur d'origine est régénéré : mêmes feuilles, formules, mises en page, images et macros ; les saisies sont écrites dans « Saisie », la ligne du rapport dans « Données » et Excel recalcule tout à l'ouverture. Export de la base complète (tous les rapports validés) pour les responsables. |
| Cycle de vie | Brouillon → validé (figé, signé, date d'émission) → nouvelle version « annule et remplace » ; annulation motivée par un responsable. Numéro de document unique parmi les rapports validés. |
| GMAO | Fiche par appareil (DCVG ou compteur) : identification, historique, courbe d'erreur ± incertitude, prochaine VPE (+12 mois) et prochaine VP compteur, alertes à 60 jours. Recherche par n° de série, client, site ou n° de rapport. |
| Comptes | Rôles **technicien**, **responsable**, **administrateur** ; mot de passe provisoire à changer à la première connexion ; signature dessinée ou importée ; journal d'activité. |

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

### Docker

```bash
docker build -t report-dresser .
docker run -d -p 3000:3000 -v report-dresser-data:/data --name report-dresser report-dresser
docker logs report-dresser   # code d'installation
```

### Mise en production

- Placez l'application derrière un reverse-proxy HTTPS (nginx, Caddy, IIS…) : le cookie de session
  est marqué `Secure` dès que la requête arrive en HTTPS.
- Sauvegardez régulièrement le dossier `DATA_DIR` (base SQLite + classeur modèle).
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

## Tests

```bash
REPORT_DRESSER_TEMPLATE=/chemin/vers/Logiciel_VP_VPe_Dcvg_Version_16_SM.xlsm npm test
```

- `test/excel-parity.test.js` compare le moteur de calcul aux valeurs **calculées par Excel et
  enregistrées dans le classeur** (feuilles Saisie et Incert, et un rapport de la feuille Données).
- `test/app.test.js` déroule l'API : installation, droits, création, validation, doublon de numéro,
  export Excel, nouvelle version, GMAO, visibilité entre techniciens, annulation, export de la base.

Sans le classeur, seules les étapes qui n'en ont pas besoin sont exécutées.

## Organisation du code

```
server/    API Express, authentification, base SQLite, import/export du classeur (.xlsm)
shared/    schéma des champs (cellules de « Saisie » / colonnes de « Données ») et moteur de calcul
public/    interface (JavaScript natif, sans framework ni étape de build)
test/      tests node:test
```

## Limites connues

- La correspondance avec Excel est vérifiée sur les cas du classeur fourni ; un écart reste possible
  sur des combinaisons jamais rencontrées. Contrôlez quelques rapports en ouvrant l'export Excel.
- Un DCVG de conversion **T** nécessite l'altitude du site pour le calcul d'incertitude (comme dans
  le classeur).
- Les macros VBA ne sont pas exécutées par l'application ; elles restent présentes dans les fichiers
  exportés.
