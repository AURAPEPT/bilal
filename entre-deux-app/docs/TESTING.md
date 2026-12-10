# Tests — Entre-Deux

Quatre niveaux de vérification, du plus rapide au plus complet :

| Commande | Ce qui tourne | Durée |
| --- | --- | --- |
| `npm run test:db` | `scripts/test-db.sh` (BACKEND) : cluster PostgreSQL jetable + imitation minimale de Supabase, migrations, 1 320 vérifications SQL (RLS, triggers, RPC) | ~10 s |
| `npm run test:api` | `e2e/api/*.spec.ts` : supabase-js contre la **pile locale** (vrai serveur Auth, vrai PostgREST, Storage émulé), sans navigateur ni Next.js | ~3 s |
| `npm run test:v1` | `e2e/v1/*.spec.ts` : routes `/api/v1` de l'appli iPhone appelées en HTTP (`fetch` + jeton Bearer) sur `next start` (§4 pour le build), et révocation Apple contre un faux serveur local | ~5 s |
| `npm run test:ui` | `e2e/ui/*.spec.ts` : parcours navigateur, captures et accessibilité, projets `mobile` (390×844) + `desktop` (1440×900) sur `next start` (§4) | ~5 min |
| `npm run test:e2e` | tous les projets Playwright : `api` + `v1` + `mobile` + `desktop` | ~5 min |

## 1. La pile locale « compatible Supabase », sans Docker

`supabase start` a besoin de Docker. La pile de `scripts/local-stack/` reproduit les
services utilisés par l'application avec des binaires natifs compilés à partir des
**registres de paquets** (apt, proxy.golang.org, Hackage, npm) :

| Service | Port | Implémentation |
| --- | --- | --- |
| Passerelle API (= `NEXT_PUBLIC_SUPABASE_URL`) | 54321 | `gateway.mjs` (rôle de Kong) : `/auth/v1`, `/rest/v1`, `/storage/v1`, contrôle de la clé `apikey`, CORS pour `http://localhost:3000` |
| PostgreSQL 16 | 54322 | paquet Ubuntu, initialisé par `init-supabase.sql` (rôles, schémas, privilèges par défaut de Supabase) |
| Auth (GoTrue) | 9999 | **supabase/auth** compilé depuis le module Go (master `de07a71`, après v2.199.0) |
| PostgREST | 3001 | **postgrest 9.0.1** compilé depuis Hackage (GHC 8.8.4) |
| Storage | 54326 | `storage-emulator.mjs` : sous-ensemble de l'API Storage utilisé par supabase-js, **politiques RLS de `storage.objects` appliquées** |
| Puits SMTP / API e-mails | 54325 / 54324 | `smtp-sink.mjs` (≈ Inbucket) |
| Realtime | — | **non fourni** (`/realtime/v1` répond 501) |

### Installation (une fois par machine)

```bash
npm run stack:install      # = scripts/local-stack/install.sh
```

* **Auth** (~2 min) : `go mod download github.com/supabase/auth@<pseudo-version>` via
  proxy.golang.org, plus le module imbriqué `internal/forks/godotenv` (absent de l'archive
  du module parent), puis `go build`. Le `go.mod` exige Go ≥ 1.27.4 : avec
  `GOTOOLCHAIN=auto` (défaut), la chaîne est téléchargée depuis proxy.golang.org.
* **PostgREST** (~30–60 min la première fois) : Hackage s'arrête à `postgrest-9.0.1`
  (bornes `base < 4.16`, `aeson < 1.6`…) que le GHC 9.4 d'Ubuntu 24.04 ne peut pas
  compiler. Le script récupère **GHC 8.8.4 du dépôt apt d'Ubuntu 22.04** (état apt
  séparé, rien n'est installé dans `/usr`), le relocalise dans un préfixe privé, met
  à jour les clés racines de Hackage dans la config cabal (cabal 3.8 a d'anciennes
  clés : « root.json does not have enough signatures »), puis compile avec
  `--constraint='bytestring>=0.10.12'` (postgrest 9.0.1 utilise `BS.strip`).
* Binaires et chaînes de compilation : `~/.local/share/entre-deux-stack/`
  (`ENTRE_DEUX_STACK_HOME`), versions dans `VERSIONS`.
* Paquets apt requis : `postgresql-16`, `cabal-install`, `libpq-dev`, `zlib1g-dev`,
  `libgmp-dev` (installés par le script s'il tourne en root).

### Utilisation

```bash
npm run stack:up       # démarre tout ; 1er démarrage : initdb + migrations ; écrit .env.e2e
npm run stack:status   # état des services
npm run stack:down     # arrête (données conservées)
npm run stack:reset    # efface base + fichiers + e-mails, redémarre, ré-applique les migrations
```

* Données d'exécution (jetables) : `/tmp/entre-deux-stack` (`ENTRE_DEUX_STACK_STATE`) ;
  journaux dans `/tmp/entre-deux-stack/logs/*.log`.
* Migrations : `supabase/migrations/*.sql` appliquées **en tant que `postgres`
  (non super-utilisateur, comme sur Supabase)**, une transaction par fichier, tracées dans
  `supabase_migrations.schema_migrations`. Au démarrage suivant, seules les nouvelles
  sont appliquées ; une migration déjà appliquée puis **modifiée** déclenche un
  avertissement : lancer `npm run stack:reset`.
* `.env.e2e` (ignoré par git, généré à chaque `stack:up`) :
  `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL=http://localhost:3000`. Les clés
  sont signées avec le secret JWT **public** de développement de la CLI Supabase (stables
  d'un démarrage à l'autre). Ne jamais les utiliser ailleurs qu'en local.
* Postgres direct : `psql postgresql://postgres@127.0.0.1:54322/postgres`
  (super-utilisateur : `supabase_admin`).
* E-mails capturés : `curl 'http://127.0.0.1:54324/messages/latest?to=<adresse>'`
  (`verifyLinks` contient le lien magique, `otp` le code à 6 chiffres). Boîte ouverte à
  toutes les adresses : l'appli iPhone peut utiliser n'importe quelle adresse
  `…@entre-deux.test` et lire le code au même endroit (`/messages?to=<adresse>` pour
  la liste).
* Modèles d'e-mail en français : `scripts/local-stack/templates/magic_link.html` et
  `confirmation.html`. Ils contiennent le lien **et** le code (`{{ .Token }}`), comme
  ceux de `docs/SETUP.md` §5.1 bis. Le puits SMTP les sert en HTTP
  (`http://127.0.0.1:54324/templates/<nom>.html`) et Auth les télécharge
  (`GOTRUE_MAILER_TEMPLATES_*`). Auth garde le modèle en cache : après une
  modification, relancer la pile (`npm run stack:down && npm run stack:up`).

### Configuration Auth (équivalente à `supabase/config.toml`)

`SITE_URL=http://localhost:3000`, liste blanche `http://localhost:3000/**` et
`http://127.0.0.1:3000/**`, JWT HS256 (secret partagé avec PostgREST et Storage),
`aud=authenticated`, rôles admin `service_role`, e-mail activé sans confirmation
(`enable_confirmations = false`), liens des e-mails en URL complète
`http://127.0.0.1:54321/auth/v1/verify`, PKCE, rotation des jetons de rafraîchissement
(réutilisation 10 s), intervalle minimal entre deux e-mails à la même adresse : 1 s,
limites de débit Auth relevées pour les tests, code à 6 chiffres valable 1 heure
(`GOTRUE_MAILER_OTP_LENGTH=6`, `GOTRUE_MAILER_OTP_EXP=3600`), objets d'e-mails en
français. **Google et Apple sont désactivés**
(impossible sans réseau ni identifiants : à tester sur un projet Supabase de staging).

## 2. Tests de la base — `npm run test:db`

Écrits et maintenus par le BACKEND (`supabase/tests/`), voir l'en-tête de
`scripts/test-db.sh`. Indépendants de la pile locale (port 54329, cluster jetable).

## 3. Tests d'API — `npm run test:api`

Pile démarrée (`npm run stack:up`), puis `npm run test:api`. Aucun navigateur, aucun
serveur Next.js : supabase-js parle à la passerelle comme le fait l'application.

| Spec | Ce qui est prouvé |
| --- | --- |
| `auth.spec.ts` | inscription par lien magique avec **PKCE complet** (jeton `pkce_…` dans l'e-mail, redirection `…/auth/callback?code=…` sans jeton dans l'URL, code inutilisable sans le bon `code_verifier`, non rejouable) ; **profil créé automatiquement** (pseudo provisoire `u_…`, non onboardé) ; redirection hors liste blanche ignorée ; reconnexion d'un compte existant ; un compte non onboardé ne peut pas publier |
| `rls.spec.ts` | lecture **anonyme refusée** (42501) sur les tables et `feed_page` ; un **non-ami ne lit pas** une publication « amis » (requête directe, `can_view_post`, `feed_page`), une amie oui ; **impossible de modifier/supprimer** la publication d'un autre ; impossible de publier au nom d'un autre |
| `storage.spec.ts` | **envoi hors de son dossier refusé** (3 buckets, et en anonyme) ; **types MIME interdits refusés** (`text/html` renommé `.png`, `image/svg+xml`) ; taille maximale du bucket ; **URL signée d'un média invisible refusée** (non-ami, anonyme), accordée et téléchargeable pour une amie ; jeton falsifié refusé |
| `rpc.spec.ts` | `get_or_create_dm` **refusé entre non-amis** (`not_friends`), accepté et idempotent entre amis, conversation invisible pour un tiers ; **limite de débit** : 6e publication en une minute refusée (`rate_limited`) |
| `mobile-api.spec.ts` | registre des médias vérifiés (migration 8) : fichier **non vérifié refusé** (post, message, avatar ; message humain) ; fichier vérifié accepté, mais pas dans un autre bucket ; **fichier vérifié non remplaçable** (upsert, suppression puis renvoi, URL signée d'envoi obtenue avant la vérification) ; RPC du registre refusées aux membres ; **filtre de termes** (variantes déguisées, commentaire, bio), pas de faux positif, liste illisible pour les membres, service_role non filtré |

Sans serveur Next, ces tests inscrivent les fichiers au registre comme le fait le serveur
(`registerVerifiedMedia`, `e2e/helpers/media.ts` : mêmes RPC service_role, sans lire le
contenu). Un fichier rattaché à un post, un message ou un avatar doit **toujours** être
inscrit d'abord, sinon la base répond `invalid_media`.

### Aides réutilisables (`e2e/helpers/`)

```ts
import { createLoggedInUser, makeFriends, signInWithMagicLink, requestMagicLink } from '../helpers/users';
import { loginInBrowser, openMagicLink } from '../helpers/browser';
import { latestEmail, waitForMagicLink } from '../helpers/mail';
import { anonClient, serviceClient, tinyPng } from '../helpers/supabase';
import { apiVerifyMedia, callV1, registerVerifiedMedia } from '../helpers/media';

const alice = await createLoggedInUser();            // vrai lien magique PKCE + onboarding
const bob = await createLoggedInUser({ onboard: false });
await makeFriends(alice, bob);                       // demande + acceptation (RPC)
await alice.client.from('posts').insert({ body: 'Salut', category: 'discut' });

// Navigateur (projets mobile/desktop) :
await loginInBrowser(context, alice);                // cookies @supabase/ssr exacts
// …ou parcours 100 % interface : relever l'id du dernier e-mail, remplir le
// formulaire de connexion, puis ouvrir le lien reçu (le navigateur détient le vérificateur PKCE) :
const before = (await latestEmail(email))?.id;
/* … page.fill / page.click sur le formulaire … */
await openMagicLink(page, email, before);
```

Chaque test crée ses propres utilisateurs (adresses uniques `@entre-deux.test`) : pas
besoin de remettre la base à zéro entre deux exécutions.

## 3 bis. Routes de l'appli iPhone — `npm run test:v1`

Projet Playwright `v1` (`e2e/v1/`) : pas de navigateur, mais le serveur Next est
nécessaire (`webServer`, même build qu'au §4). `callV1(route, { token, body })` appelle
`/api/v1/<route>` sans suivre de redirection.

```bash
set -a; . ./.env.e2e; set +a; npx next build    # après chaque changement du code
npm run test:v1
```

Ne jamais ajouter `--project=api` dans la même commande : cela désactive le `webServer`.

| Spec | Ce qui est prouvé |
| --- | --- |
| `api-v1.spec.ts` | règles communes des 3 routes : 401 sans jeton, jeton faux ou `Basic` ; 405 + `Allow: POST` ; 400 (JSON illisible, champ en trop), 415, 413 ; en-têtes `no-store`, `nosniff`, ni cookie ni redirection ; messages sans détail technique. `media/verify` : vraie image vérifiée puis rattachable ; HTML déguisé → 422 et fichier supprimé ; type annoncé faux → 422 ; plusieurs fichiers : tout ou rien ; fichier d'un autre → 403 sans y toucher ; requêtes hors contrat → 400 ; fichier absent → 422 ; compte suspendu → 403 ; limite horaire → 429 sans supprimer le fichier. `activity` : `{}` ou corps vide, idempotent |
| `account-delete.spec.ts` | mauvais pseudo → 403 ; pseudo vide → 400 ; bon pseudo (majuscules, `@`, espaces tolérés) → compte, profil et fichiers supprimés ; code Apple ignoré pour un compte non Apple ; ancien jeton → 401 |
| `apple.spec.ts` | secret client ES256 vérifié avec la clé publique (en-tête, charge, signature de 64 octets, durée bornée, clé avec `\n` littéraux ou base64 seul) ; révocation contre un faux `appleid.apple.com` sur 127.0.0.1 : 2e `client_id` essayé si le 1er est refusé, `refresh_token` puis `access_token` révoqué avec le bon `token_type_hint`, aucun appel à `/auth/revoke` si le code appartient à un autre compte Apple, « failed » sur refus ou réseau coupé |

Test serveur isolé de la vérification des fichiers (sans Playwright) :
`set -a; . ./.env.e2e; set +a; NODE_OPTIONS=--conditions=react-server npx --yes tsx --tsconfig ./tsconfig.json e2e/server/media-verify.mts`.

## 4. Tests navigateur — `npm run test:ui`

Specs dans `e2e/ui/`, jouées dans deux projets : `mobile` (390×844, tactile) et
`desktop` (1440×900), en `fr-FR`. `playwright.config.ts` lance `next start` sur le port
3000 à partir d'un **build existant** ; les `NEXT_PUBLIC_*` étant figées au build,
celui-ci doit être fait avec les variables de la pile :

```bash
npm run stack:up
set -a; . ./.env.e2e; set +a; npx next build
npm run test:ui                  # mobile + desktop (npm run test:e2e : API comprise)
npx playwright test e2e/ui/feed.spec.ts --project=mobile   # un seul fichier / projet
npm run test:a11y                # accessibilité seule (axe-core)
```

Build séparé, sans toucher au `.next` d'un serveur déjà lancé : préfixer `next build`
**et** `playwright test` par `NEXT_DIST_DIR=.next/qa` (lu par `next.config.ts`). Un tel
build réécrit `tsconfig.json` (chemins `.next/qa/types`) : `git checkout -- tsconfig.json`
ensuite. Si un serveur tourne déjà sur :3000, il est réutilisé : le relancer après chaque
build, sinon les tests jouent l'ancien code.

| Spec | Parcours |
| --- | --- |
| `public.spec.ts` | accueil, connexion (boutons Google / Apple présents), pages légales, `/cgu#offres`, 404 en français, redirection `/fil` → `/connexion` |
| `auth.spec.ts` | lien magique saisi dans l'interface → `/bienvenue` (cases âge + CGU **décochées** et obligatoires), pseudo → `/fil` ; déconnexion possible depuis `/bienvenue` |
| `feed.spec.ts` | post texte puis photo (vrai PNG), j'aime, commentaire, suppressions ; catégories, onglet « Amis » |
| `offers.spec.ts` | offre : champs obligatoires, case de certification, avertissements, date de publication, détail `/taff/[id]`, « Je suis intéressé·e » |
| `social.spec.ts` | deux comptes : demande d'ami, acceptation, message privé avec photo (vu au rechargement), blocage, déblocage dans `/parametres` |
| `groups.spec.ts` | groupe public (création, adhésion, post) et privé (demande, acceptation par l'admin) |
| `moderation.spec.ts` | formulaire public `/signaler` (nom / e-mail obligatoires sauf « abus sexuel sur mineur », accusé de réception dans le puits SMTP) ; signalement d'un post ; décision motivée d'un modérateur (inséré dans `public.moderators` par `serviceClient()`) dans `/admin`, notification et `/moderation` de la personne visée |
| `settings.spec.ts` | export JSON, suppression du compte (pseudo à retaper, données effacées) |
| `visual.spec.ts` | captures des écrans principaux (DPR 1, clair / sombre, menus, dialogues, clavier mobile simulé) ; échoue sur débordement horizontal ou erreur JS |
| `a11y.spec.ts` | axe-core (WCAG 2.1 A/AA) sur les pages publiques et membres, thèmes clair et sombre : échec sur toute violation `serious` ou `critical`, les autres en annotation |

Captures de `visual.spec.ts` : dossier `QA_SHOTS_DIR` (défaut `test-results/qa`) ; à
regarder à l'œil (textes coupés, chevauchements, contrastes). Données réalistes créées par
`seedWorld()` (`e2e/helpers/seed.ts`, qui vérifie ses photos par `POST /api/v1/media/verify`) ; aides d'interface dans `e2e/helpers/ui.ts`
(`userPage`, `toast`, `realPng`, `expectNoHorizontalOverflow`, `collectPageErrors`).

Pièges connus :

* Le routeur garde les pages précédentes montées mais masquées : préférer `getByRole`
  (qui ignore le contenu masqué) ou limiter la recherche au formulaire concerné.
* Les toasts sont répétés dans une région `aria-live` : utiliser l'aide `toast(page, texte)`.
* `/signaler` refuse un envoi fait moins de 4 s après l'affichage (anti-robot) : attendre
  avant de valider.
* `/signaler` accepte 5 envois par connexion et par 24 h (empreinte de l'IP) : chaque test
  envoie une IP fictive dans `x-forwarded-for` (`freshConnection`, `moderation.spec.ts`),
  que `next start` conserve en local.
* Pas de Realtime ni d'OAuth en local : les messages se vérifient en rechargeant la page,
  les boutons Google / Apple seulement par leur présence.
* La pile locale s'arrête avec le processus qui l'a lancée : la démarrer depuis un terminal
  qui reste ouvert, pas depuis un script lancé en tâche de fond. Symptôme : `ECONNREFUSED`
  sur 127.0.0.1:54324 (puits SMTP) dans presque tous les tests ; `npm run stack:status`.
* Journal du serveur : « Route /fil used `cookies()` inside `after()` » peut apparaître une
  fois lors d'un passage complet. C'est un rendu qui se poursuit après une navigation
  abandonnée par le navigateur ; sans effet sur la page ni sur les tests.

`E2E_BASE_URL=<url>` désactive le serveur intégré (application déjà lancée ailleurs).
Navigateurs : ceux de `/opt/pw-browsers` (`PLAYWRIGHT_BROWSERS_PATH`) ; ne jamais lancer
`playwright install`. `@playwright/test` est épinglé à la version du Playwright global
(1.63.0). Traces désactivées, captures d'écran en cas d'échec seulement.

## 5. Ce qui n'est PAS couvert localement (à vérifier sur un projet Supabase de staging)

* **Realtime** (messages et notifications en direct) : pas de serveur Realtime ;
  `/realtime/v1` répond 501. La publication `supabase_realtime` est bien créée et
  vérifiée par `test:db`, mais la diffusion (et son filtrage par RLS) ne l'est pas.
* **OAuth Google / Apple** : désactivé (pas d'identifiants ni de réseau).
* **CDN, transformations d'images** (`/render/image`), en-têtes de cache du CDN.
* **Storage** : `move`, `copy`, création/modification de buckets par l'API → 501
  (les buckets viennent des migrations). Comme le vrai Storage, l'émulateur valide le
  type MIME **déclaré** (`Content-Type`), pas le contenu : un fichier HTML déclaré
  `image/png` serait accepté. Le serveur vérifie donc les octets magiques
  (`src/lib/media/verify.ts`) et la base exige un fichier vérifié.
  Le trigger `storage_objects_verified_lock` (fichier vérifié non remplaçable) est
  prouvé avec l'émulateur, qui écrit dans `storage.objects` comme le vrai service
  (nouvel `id`/`version` à chaque envoi). Il reste à rejouer `mobile-api.spec.ts`
  contre le vrai Storage de staging.
* **Révocation Apple** : testée contre un faux serveur local seulement ; l'échange réel
  avec `appleid.apple.com` demande un compte Apple Developer et un vrai code.
* **PostgREST 9.0.1** au lieu de v12/v13 sur Supabase : mêmes politiques et mêmes
  erreurs PostgreSQL, mais certaines fonctions récentes de l'API (ex. embeddings
  « spread » `...table()`, agrégats, `Prefer: max-affected`) n'existent pas en v9.
  Un appel qui échoue seulement ici doit être revérifié sur staging.
* Extensions absentes : `pgjwt`, `pg_graphql`, `pg_net`, `pg_cron`, Vault ;
  `safeupdate` (UPDATE/DELETE sans filtre refusés sur Supabase) n'est pas chargé.
* Secret JWT symétrique (HS256) : un projet Supabase récent peut signer avec des clés
  asymétriques (ES256) ; le code doit passer par `supabase.auth.getUser()` /
  `getClaims()`, jamais par une vérification locale du secret.

## 6. Versions de référence

| Composant | Version |
| --- | --- |
| PostgreSQL | 16.15 (Ubuntu 24.04) |
| Auth (GoTrue) | v2.199.0+master.de07a71 (`github.com/supabase/auth@v1.11.1-0.20261202111247-de07a71a7245`), Go 1.27.4 |
| PostgREST | 9.0.1 (Hackage), GHC 8.8.4 (Ubuntu jammy), cabal-install 3.8.1, bytestring 0.10.12.1 |
| Node.js | 22 (services de la pile, sans dépendance) |
| Playwright | 1.63.0 (Chromium 158) |
| supabase-js / @supabase/ssr | 2.120.x / 0.12.7 |

## 7. Dépannage

* Un service ne démarre pas : `tail -n 50 /tmp/entre-deux-stack/logs/<service>.log`.
* Port occupé (54321, 54322, 9999, 3001…) : variables `LOCAL_STACK_*_PORT`
  (voir `scripts/local-stack/env.sh`) — `.env.e2e` suit automatiquement.
* Migration modifiée ou base incohérente : `npm run stack:reset`.
* En root, PostgreSQL tourne sous l'utilisateur système `postgres` (`PG_SYSTEM_USER`).
