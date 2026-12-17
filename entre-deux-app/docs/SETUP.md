# Entre-Deux — mise en place (Supabase, OAuth, Vercel)

Ce guide part de zéro : projet Supabase, schéma de base, connexion Google / Apple,
variables d'environnement, déploiement Vercel, tests de la base et gestion des modérateurs.
Les écrans des consoles (Supabase, Google, Apple, Vercel) changent souvent : en cas de doute,
la documentation officielle citée fait foi.

## 1. Prérequis

- Node.js 20 ou plus récent, et les dépendances installées (`npm install` dans `entre-deux-app/`).
- Un compte Supabase (https://supabase.com) et un compte Vercel (https://vercel.com).
- La CLI Supabase, utilisée via `npx supabase …` (aucune installation globale nécessaire).
- Pour la connexion Apple : un compte **Apple Developer payant** (Apple Developer Program).
- Pour les tests de la base : PostgreSQL 15, 16 ou 17 installé localement (voir § 7). Docker n'est pas nécessaire.

## 2. Créer le projet Supabase

1. Dans le tableau de bord Supabase : **New project**.
2. Choisis une **région dans l'Union européenne** (les données des membres restent dans l'UE, ce qui simplifie la conformité RGPD).
3. Note le mot de passe de la base (il sera demandé par `supabase link`) et l'**identifiant du projet** (`project ref`, visible dans l'URL du tableau de bord et dans `https://<project-ref>.supabase.co`).

## 3. Appliquer le schéma (migrations)

Depuis `entre-deux-app/` :

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
```

`db push` applique, dans l'ordre, les fichiers de `supabase/migrations/` :

| Fichier | Contenu |
|---|---|
| `…_schema.sql` | types énumérés, tables, contraintes, index |
| `…_functions.sql` | fonctions utilitaires des politiques RLS et fonctions RPC |
| `…_triggers.sql` | création du profil à l'inscription, compteurs, notifications, limites de débit, modération |
| `…_rls.sql` | droits par colonne et politiques RLS de toutes les tables |
| `…_storage_realtime.sql` | buckets `avatars` (public), `post-media`, `message-media` et `moderation-evidence` (privés), politiques Storage, publication Realtime |
| `…_retention.sql` | durées de conservation (`run_retention()`), archive LCEN des comptes supprimés, comptes inactifs, preuves retirées, fichiers orphelins, mesure des destinataires actifs (art. 24 §3 DSA) |

Vérifications rapides après le premier `db push` :

- **Table Editor** : toutes les tables du schéma `public` affichent « RLS enabled ».
- **Storage** : les quatre buckets existent, avec leurs limites de taille et de types ; `moderation-evidence` n'a **aucune** politique (service_role seulement).
- **Database > Publications** : `supabase_realtime` contient `messages`, `notifications` et `conversation_members`.

Pour toute évolution du schéma : ajouter une **nouvelle** migration (ne jamais modifier une migration déjà appliquée en production), la tester (§ 7), puis `npx supabase db push`.

## 4. Variables d'environnement

Copie le modèle puis remplis-le :

```bash
cp .env.example .env.local
```

| Variable | Où la trouver | Portée |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings > Data API (`https://<project-ref>.supabase.co`) | publique |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API Keys : clé *publishable* (`sb_publishable_…`) ou ancienne clé *anon* | publique |
| `NEXT_PUBLIC_SITE_URL` | URL du site sans « / » final (`http://localhost:3000` en local) | publique |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings > API Keys : clé *secret* (`sb_secret_…`) ou ancienne clé *service_role* | **secrète, serveur uniquement** |
| `CRON_SECRET` | à générer (`openssl rand -hex 32`, lettres et chiffres, ≥ 16 caractères) ; Vercel l'envoie à la tâche planifiée (§ 6) | **secrète, serveur uniquement** |
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_IDS` | facultatives, pour l'appli iPhone : révocation des jetons « Se connecter avec Apple » à la suppression d'un compte (§ 5.3). Team ID, Key ID et contenu du fichier `.p8` d'une clé « Sign in with Apple » ; `APPLE_CLIENT_IDS` = bundle ID de l'appli, puis Services ID du site s'il existe, séparés par des virgules. `npm run check:launch` signale une configuration incomplète | **secrètes, serveur uniquement** |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | prestataire d'e-mails transactionnels (SMTP). `SMTP_PORT` : 587 (STARTTLS exigé) ou 465 (TLS) ; `SMTP_FROM` : `Entre-Deux <no-reply@ton-domaine>` sur un domaine authentifié (SPF/DKIM) | **secrètes, serveur uniquement** |

Règles :

- `.env.local` n'est jamais commité (`.gitignore` ignore `.env*`, sauf `.env.example`).
- La clé secrète contourne la RLS : elle n'est lue que par `src/lib/supabase/admin.ts` (module `server-only`) et ne doit jamais être préfixée par `NEXT_PUBLIC_`.
- `next.config.ts` lit `NEXT_PUBLIC_SUPABASE_URL` **au démarrage / au build** pour construire la Content-Security-Policy (origines Supabase autorisées) : après un changement de cette variable, relance `next dev` ou redéploie.
- Sans ces variables, le site ne plante pas au démarrage : un message explicite s'affiche dans la console du serveur ; en développement les pages membres redirigent vers `/connexion`, en production elles échouent avec ce même message dans les journaux.

## 5. Authentification

### 5.1 URL de redirection

Dans **Authentication > URL Configuration** :

- **Site URL** : l'URL de production (ex. `https://entre-deux.fr`).
- **Redirect URLs** : ajoute chaque adresse de retour de l'application, par exemple :
  - `http://localhost:3000/auth/callback`
  - `https://<ton-domaine>/auth/callback`
  - les déploiements de prévisualisation Vercel si tu t'en sers (Supabase accepte des motifs avec `*` ; limite-les à ton équipe Vercel).

L'application échange le code reçu sur `/auth/callback` (flux PKCE). Le paramètre `next` y est limité aux chemins internes (commençant par `/`, jamais `//`).

### 5.1 bis E-mail de connexion : lien (site) et code (appli)

Le même e-mail sert au site et à l'appli iPhone :
- le site utilise le **lien**, vérifié côté serveur. Il marche aussi s'il est ouvert sur un autre appareil que celui de la demande. Sans ce lien `token_hash`, il ne marche que dans le navigateur qui l'a demandé (l'écran de connexion le dit) ;
- l'appli utilise le **code** à 6 chiffres (`{{ .Token }}`), saisi dans l'appli puis vérifié par `verifyOtp({ email, token, type: 'email' })`. Un lien ouvert sur l'iPhone mènerait au site, pas à l'appli.

Supabase demande d'ajouter `{{ .Token }}` aux modèles **Magic Link** et **Confirm signup**. Il précise : « If either template still contains a link, users can still sign in by clicking it » ([Passwordless email logins](https://supabase.com/docs/guides/auth/auth-email-passwordless), lu le 06/12/2026). Le même code est valable 1 heure par défaut, et une adresse ne peut redemander un e-mail qu'une fois par 60 secondes (même page).

Dans **Authentication > Email Templates**, remplace les deux modèles. Garde les liens tels quels : `type=email` accepte le jeton d'inscription comme celui de connexion (code source de Supabase Auth, `internal/api/verify.go`, branche `EmailOTPVerification`).

**Magic Link**. Objet : `Ton code de connexion Entre-Deux`

```html
<h2>Ton code de connexion Entre-Deux</h2>
<p>Bonjour,</p>
<p>Pour te connecter à Entre-Deux depuis l’appli, saisis ce code :</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:monospace">{{ .Token }}</p>
<p>Sur le site, tu peux aussi cliquer sur ce lien :</p>
<p><a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email">Me connecter à Entre-Deux</a></p>
<p>Le code et le lien sont valables 1 heure et ne servent qu’une fois.<br>
Si tu n’as rien demandé, ignore cet e-mail : personne ne peut se connecter sans ce code.</p>
```

**Confirm signup** (envoyé à la première connexion si la confirmation des adresses est activée). Objet : `Confirme ton adresse e-mail Entre-Deux`

```html
<h2>Bienvenue sur Entre-Deux</h2>
<p>Bonjour,</p>
<p>Pour confirmer ton adresse e-mail depuis l’appli, saisis ce code :</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:monospace">{{ .Token }}</p>
<p>Sur le site, tu peux aussi cliquer sur ce lien :</p>
<p><a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email">Confirmer mon adresse</a></p>
<p>Le code et le lien sont valables 1 heure et ne servent qu’une fois.<br>
Si tu n’as rien demandé, ignore cet e-mail.</p>
```

« 1 heure » suppose la durée par défaut. Si tu changes la durée de validité des codes (réglages du fournisseur Email ; emplacement exact à vérifier dans le tableau de bord), corrige le texte. Garde une longueur de code de 6 chiffres : l'appli attend 6 chiffres. La pile locale utilise ces mêmes textes (`scripts/local-stack/templates/`), avec le lien de vérification d'Auth au lieu de `/auth/callback`. Configure aussi un **SMTP personnalisé** (Authentication > SMTP Settings) : le service d'e-mail intégré de Supabase est limité et réservé aux essais.

### 5.2 Google

Suis la documentation officielle : https://supabase.com/docs/guides/auth/social-login/auth-google

En résumé (section « web » de cette page) :

1. Dans Google Cloud Console, configure l'écran de consentement OAuth (nom de l'application, adresse de contact, domaines autorisés ; portées `openid`, `email`, `profile`).
2. Crée un identifiant **OAuth client ID** de type **Web application** :
   - *Authorized JavaScript origins* : l'URL du site ;
   - *Authorized redirect URIs* : l'URL de callback affichée par Supabase dans **Authentication > Providers > Google** (de la forme `https://<project-ref>.supabase.co/auth/v1/callback`).
3. Recopie le *Client ID* et le *Client secret* dans **Authentication > Providers > Google**, puis active le fournisseur.

### 5.3 Apple

Suis la documentation officielle : https://supabase.com/docs/guides/auth/social-login/auth-apple

- **Un compte Apple Developer payant est obligatoire** ; sans lui, laisse le bouton Apple désactivé.
- La page Supabase décrit, pour le web : l'App ID avec la capacité « Sign in with Apple », le **Services ID** (qui sert d'identifiant client), la déclaration du domaine et de l'URL de retour (le callback Supabase), la clé de signature `.p8`, et la génération du secret client.
- Le secret client généré à partir de la clé `.p8` **expire** (6 mois au plus selon Apple) : note sa date d'expiration et renouvelle-le avant, sinon la connexion Apple cessera de fonctionner.
- Apple peut ne transmettre le nom de la personne qu'à la toute première connexion, et peut masquer l'adresse e-mail (relais privé) : l'onboarding fait de toute façon choisir le pseudo et le nom affiché.
- **Appli iPhone, suppression de compte** : Apple demande, si l'appli propose « Se connecter avec Apple », d'« use the Sign in with Apple REST API to revoke user tokens when deleting an account » ([actualité Apple du 24 mai 2022](https://developer.apple.com/news/?id=12m75xbj)). `POST /api/v1/account/delete` le fait quand l'appli transmet un code d'autorisation Apple récent, si les quatre variables `APPLE_*` (§ 4) sont posées sur Vercel :
  - `APPLE_PRIVATE_KEY` : le contenu du `.p8`. Une clé « Sign in with Apple » du même Team ID convient ; ce peut être celle du secret client Supabase ;
  - `APPLE_CLIENT_IDS` : le bundle ID de l'appli en premier, car le code d'une connexion native est émis pour lui.

  Sans ces variables, le compte est quand même supprimé et le serveur journalise « révocation ignorée ». Ce cas n'est pas testé contre le vrai serveur d'Apple : fais l'essai une fois avec un compte de test avant la soumission.

### 5.4 Lien magique (e-mail)

Le fournisseur **Email** est actif par défaut. Le service d'envoi intégré de Supabase est fortement limité en débit et réservé aux essais : avant l'ouverture au public, configure un SMTP (Authentication > Emails > SMTP Settings) et relis les modèles de messages (en français).

### 5.5 En local avec la CLI (facultatif)

`supabase/config.toml` décrit la pile locale (`npx supabase start`, qui nécessite Docker). Les secrets OAuth y sont lus depuis l'environnement du shell :
`SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`,
`SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET`.
Dans ce cas, `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321` et les clés affichées par `npx supabase status`.

## 6. Déploiement sur Vercel

1. **Add New > Project**, importe le dépôt ; si l'application est dans un sous-dossier, règle **Root Directory** sur `entre-deux-app`.
2. Dans **Settings > Environment Variables**, ajoute les variables du § 4 (dont `CRON_SECRET` et `SMTP_*` pour l'environnement **Production**) :
   - `NEXT_PUBLIC_SITE_URL` = l'URL de production (et, pour les prévisualisations, l'URL correspondante si tu les utilises) ;
   - `SUPABASE_SERVICE_ROLE_KEY` : jamais exposée au navigateur (pas de préfixe `NEXT_PUBLIC_`).
3. Déploie, puis ajoute l'URL de production (et ton domaine) aux **Redirect URLs** de Supabase (§ 5.1) et aux origines autorisées chez Google.
4. Vérifie les en-têtes de sécurité sur la page d'accueil (onglet Réseau du navigateur) : `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, etc.
   Si une ressource légitime est bloquée, la console du navigateur l'indique (directive CSP en cause) : ajuste `next.config.ts`.

**Tâche planifiée de conservation** (`vercel.json`) : chaque jour vers 03 h 17 UTC (sur le plan Hobby, Vercel la déclenche à un moment quelconque de cette heure-là), Vercel appelle `GET /api/cron/retention` sur le déploiement de production avec l'en-tête `Authorization: Bearer <CRON_SECRET>` (documentation Vercel « Managing Cron Jobs », consultée le 5 décembre 2026). La route refuse tout appel si `CRON_SECRET` manque ou ne correspond pas. Elle :

- applique les durées de conservation en base (`run_retention()`, voir § 10) ;
- supprime les comptes inactifs depuis 2 ans **prévenus au moins 30 jours avant** (puis leurs fichiers), et envoie les prévenances (~30 jours avant) ; sans SMTP configuré, aucune prévenance n'est envoyée et donc **aucun compte n'est supprimé** ;
- supprime par l'API Storage les fichiers orphelins de plus de 24 h.

Elle répond en JSON avec des compteurs uniquement (aucune donnée personnelle) : consulte-les dans **Observability > Schedules > Cron Jobs > View Logs**. Une modification de `CRON_SECRET` ne prend effet qu'au déploiement suivant. Test manuel : `curl -H "Authorization: Bearer $CRON_SECRET" https://<domaine>/api/cron/retention`.

La CSP est **statique** (sans nonce) pour rester compatible avec le rendu partiel (`cacheComponents`, `partialPrefetching`) ; la justification est en tête de `next.config.ts`.

## 7. Tester la base (sans Docker)

```bash
bash scripts/test-db.sh
```

Le script crée un cluster PostgreSQL **temporaire** (détruit à la fin), y applique une imitation minimale de Supabase (`supabase/tests/00_supabase_stub.sql` : rôles `anon`/`authenticated`/`service_role`, `auth.uid()`, Storage), puis toutes les migrations, puis chaque scénario `supabase/tests/[1-9]*.sql` (chacun dans une transaction annulée). Sortie attendue : `✔ … vérifications : tout est vert.` ; code de sortie 0 si tout passe, 1 sinon.

- Binaires PostgreSQL : détectés dans `/usr/lib/postgresql/{17,16,15}/bin` ou dans le `PATH` (`initdb`, `pg_ctl`, `psql`). Sinon : `PG_BIN=/chemin/vers/bin bash scripts/test-db.sh`.
  Installation : `sudo apt install postgresql-16` (Debian/Ubuntu) ou `brew install postgresql@16` (macOS).
- Lancé en root, le script exécute PostgreSQL sous l'utilisateur système `postgres` (`PG_SYSTEM_USER` pour en changer).
- `VERBOSE=1` affiche chaque vérification ; `PG_TEST_PORT` change le port du cluster temporaire.

Limite : l'imitation ne reproduit pas tout Supabase (pas de vrai GoTrue ni de vraie API Storage : limites de taille et types des buckets non testés). Après un `db push`, un essai manuel sur le projet (inscription, publication, envoi de photo, message) reste nécessaire.

## 8. Types TypeScript

`src/lib/database.types.ts` suit le format de `supabase gen types typescript`. Après une migration, régénère-le depuis le projet lié :

```bash
npx supabase gen types typescript --linked > src/lib/database.types.ts
```

La version écrite à la main ajoute `| null` au retour de `are_friends`, `is_blocked_between`, `is_community_member`, `is_conversation_member` et `my_community_role` (ces fonctions peuvent renvoyer NULL) : la CLI ne le fait pas, garde-le en tête après une régénération.

## 9. Modération

### Nommer ou retirer un modérateur

La liste des modérateurs n'est modifiable qu'en SQL (**SQL Editor** du tableau de bord, qui s'exécute avec les droits d'administration) — aucun membre, même modérateur, ne peut la changer depuis l'application :

```sql
-- Nommer : par pseudo
insert into public.moderators (user_id)
select id from public.profiles where username = 'pseudo_du_membre';

-- Vérifier
select p.username, m.created_at
from public.moderators m join public.profiles p on p.id = m.user_id;

-- Retirer
delete from public.moderators
where user_id = (select id from public.profiles where username = 'pseudo_du_membre');
```

Un modérateur dont le compte est suspendu perd automatiquement ses droits (`is_moderator()` renvoie faux).

Suspension **définitive** : par convention, `suspended_until = 9999-12-31` (la base n'accepte pas de suspension sans fin) ; l'interface l'affiche « définitive » (`isPermanentSuspension`).

### Fonctionnement

- Un membre signale un contenu : la base enregistre une **copie figée** du contenu (`reports.content_snapshot`), y compris pour un message privé, ce qui évite aux modérateurs d'accéder aux conversations.
- Une décision = une ligne insérée dans `moderation_actions` (retrait, suspension, avertissement, classement sans suite, levée de suspension) avec un **exposé des motifs obligatoire** et son fondement (art. 17 DSA : `ground_type` = `illegal` ou `terms`, `ground_reference` = texte ou article des règles, `automated`). La base applique la décision dans la même transaction (suppression du contenu, suspension…), clôt les signalements concernés, prévient le signaleur et notifie la personne visée. Une décision ne peut plus être modifiée, sauf son gel (`legal_hold`) ; elle est purgée au bout d'un an (§ 10).
- **Procédure judiciaire** : un modérateur peut geler (`legal_hold`) une décision, un signalement ou une notice (ils échappent alors aux purges) et noter la transmission aux autorités (`authorities_notified_at`, `authorities_note`, art. 18 DSA). Pour lever un gel ou en poser un sur l'archive des comptes supprimés (`private.legal_retention`) : SQL Editor.
- **Contenus terroristes retirés** (règlement (UE) 2021/784) : copie des fichiers dans le bucket `moderation-evidence` et ligne dans `public.moderation_evidence` (service_role), conservées 6 mois (`retain_until`, prolongeable, ou `legal_hold`).
- L'identité des modérateurs n'est jamais lisible par les membres ; avec la clé secrète (serveur), elle reste consultable pour l'audit.
- Les signalements de non-membres (formulaire `/signaler`, art. 16 DSA) sont insérés côté serveur dans `public_notices` (limite globale : 300 par 24 h) et lus par les modérateurs.

## 10. Exploitation et sécurité

- **Clés** : en cas de fuite de la clé secrète, révoque-la dans Project Settings > API Keys et remplace-la sur Vercel. La clé publique ne donne que ce que la RLS autorise.
- **Suppression de compte** (RGPD) : côté serveur, avec le client `createAdminClient()` : `auth.admin.deleteUser(uid)` (la base archive l'e-mail, l'identifiant et le pseudo pour la LCEN, puis supprime le profil et ses données en cascade ; signalements et décisions restent, anonymisés), puis supprimer par l'API Storage les fichiers listés par `list_orphan_media(p_owner => uid, p_older_than => '0 seconds')` — pas tout le dossier `{uid}/`, qui peut contenir l'avatar d'un groupe encore actif ou un média conservé comme preuve.
- **Durées de conservation** (appliquées chaque nuit par `run_retention()`, détail dans `docs/CONFORMITE.md` § 2) : notifications 3 mois ; offres 3 mois après expiration (avec les intérêts) ; signalements et notices classés 6 mois ; signalements suivis d'une mesure, notices traitées et décisions 1 an (après la fin d'une suspension si elle est plus tardive) ; signalements ouverts jamais ; preuves 6 mois ; archive LCEN : identifiant et pseudo 1 an, e-mail 5 ans ; détail d'activité par membre jusqu'à l'agrégation mensuelle. Tout ce qui est gelé (`legal_hold`) est conservé. Les durées « choisies » sont à valider par un juriste.
- **Destinataires actifs** (art. 24 §3 DSA, à communiquer sur demande) : `select * from average_monthly_active_members();` (SQL Editor, ou RPC pour un modérateur) donne la moyenne des 6 derniers mois complets. Un membre est compté actif un mois donné s'il a ouvert au moins une page membre.
- **Export** (RGPD) : la fonction `export_my_data()` renvoie toutes les données du membre connecté (JSON), même suspendu.
- **Sauvegardes** : vérifie le plan de sauvegarde du projet Supabase avant l'ouverture.
- **Limites de débit** : elles sont appliquées dans la base (messages `rate_limited`) ; ajoute une protection en périphérie (pare-feu applicatif Vercel ou équivalent) avant un lancement public.
