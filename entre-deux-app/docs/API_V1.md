# API `/api/v1` — contrat entre le site et l'appli iPhone

L'appli iPhone (`../entre-deux-mobile`) parle **directement à Supabase** (supabase-js, session de
l'utilisateur, RLS) pour tout ce que la RLS couvre déjà : fil, posts, commentaires, j'aime, offres,
messages, amis, groupes, notifications, signalements, blocages, export des données (`export_my_data`).

Les Server Actions du site ne sont pas appelables proprement depuis une appli native. Les seules
opérations qui ont besoin du serveur (clé `service_role`) passent donc par ces routes HTTP :

| Route | Rôle |
|---|---|
| `POST /api/v1/media/verify` | Vérifier le type réel de fichiers envoyés dans Storage et les inscrire au registre des médias vérifiés |
| `POST /api/v1/account/delete` | Supprimer définitivement le compte (art. 17 RGPD, règle 5.1.1(v) de l'App Store) |
| `POST /api/v1/activity` | Enregistrer l'activité du jour (mesure d'audience DSA, suivi des comptes inactifs) |

Propriétaire : agent API-MOBILE (côté site). L'appli code contre ce contrat.

## 1. Règles communes

- **Authentification** : en-tête `Authorization: Bearer <access_token Supabase>`. Le serveur vérifie
  le jeton avec `supabase.auth.getUser(token)` (jamais en décodant le JWT lui-même). Pas de cookie, pas
  de session serveur : ces routes sont **exclues du proxy** (`src/proxy.ts`, matcher) pour ne jamais
  rediriger vers `/connexion` ni poser de cookie.
- **Corps** : JSON (`Content-Type: application/json`), 16 Kio au plus, validé par zod (`.strict()`).
- **Réponse** : toujours du JSON, avec `Cache-Control: private, no-store` et `X-Content-Type-Options: nosniff`.
  - Succès : `{ "ok": true, "data": … }` (HTTP 200).
  - Échec : `{ "ok": false, "error": "<code>", "message": "<texte français pour l'utilisateur>" }`.
- **Codes d'erreur** :

| HTTP | `error` | Quand |
|---|---|---|
| 400 | `invalid_request` | JSON illisible, champ manquant ou en trop, valeur hors format |
| 401 | `not_authenticated` | En-tête absent, jeton invalide ou expiré (l'appli rafraîchit la session et réessaie une fois) |
| 403 | `forbidden` | Compte suspendu, fichier hors du dossier de l'utilisateur, pseudo de confirmation faux |
| 413 | `payload_too_large` | Corps > 16 Kio |
| 415 | `unsupported_media_type` | `Content-Type` autre que JSON |
| 422 | `invalid_media` | Fichier absent, type réel non accepté, ou différent du type annoncé (le fichier est supprimé) |
| 429 | `rate_limited` | Limite de débit atteinte |
| 500 | `server_error` | Erreur interne (jamais de détail technique dans `message`) |
| 503 | `unavailable` | Configuration serveur manquante (`SUPABASE_SERVICE_ROLE_KEY`) |

- `message` vient de `humanizeError()` ou d'un texte écrit pour l'occasion : jamais de SQL, de nom de
  contrainte ou de pile d'appel.
- **CORS** : aucun en-tête CORS. L'appli native n'en a pas besoin. La version web de l'appli (Expo web,
  utilisée seulement pour les tests) passe par le même domaine ou par un proxy de développement.
- Méthodes autres que `POST` : 405 avec `Allow: POST`.

## 2. `POST /api/v1/media/verify`

Après l'envoi d'un ou plusieurs fichiers dans Storage (dossier `{uid}/`, nom `uuid.ext`), l'appli
demande au serveur d'en vérifier le contenu réel **avant** de les rattacher à un post, un message, un
avatar ou un groupe.

Requête :

```json
{ "bucket": "post-media", "paths": ["<uid>/<uuid>.jpg"], "expected": ["image"] }
```

- `bucket` : `avatars` | `post-media` | `message-media`.
- `paths` : 1 à 4 chemins (`post-media`), 1 seul pour `avatars` et `message-media`. Tous dans le dossier
  de l'utilisateur du jeton, au format de `PATH_RE` (`src/lib/media/verify.ts`), sans doublon.
- `expected` : un type par chemin (`image` | `video`), dans le même ordre. Une vidéo se publie seule.

Réponse :

```json
{ "ok": true, "data": { "media": [{ "path": "<uid>/<uuid>.jpg", "kind": "image", "mime": "image/jpeg" }] } }
```

Effets :
- Chaque fichier valide est inscrit dans `private.verified_media` (bucket, chemin, propriétaire, type
  réel, date). En base, un trigger refuse de rattacher un fichier non inscrit (voir §5).
- Un fichier invalide est supprimé, et la requête entière échoue en 422.
- Le site appelle la même logique (`verifyUploadedMedia*`) : un seul chemin de vérification.

## 3. `POST /api/v1/account/delete`

Requête :

```json
{ "confirmation": "<pseudo exact du compte>", "appleAuthorizationCode": "<facultatif>" }
```

- Même règle que la Server Action `deleteAccount` (`src/lib/actions/settings.ts`) : le pseudo saisi
  doit être celui du compte, puis `auth.admin.deleteUser` et nettoyage des fichiers orphelins.
- `appleAuthorizationCode` : si le compte est lié à « Se connecter avec Apple », l'appli redemande une
  connexion Apple juste avant la suppression et transmet le code d'autorisation obtenu. Le serveur
  l'échange puis révoque le jeton auprès d'Apple (« Sign in with Apple REST API », `/auth/revoke`), si
  les variables `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` et `APPLE_CLIENT_IDS` sont posées.
  La suppression du compte n'échoue jamais à cause d'Apple (révocation au mieux, journalisée sans
  identifiant). Le besoin exact est à vérifier dans la documentation Apple par l'agent API-MOBILE.

Réponse : `{ "ok": true, "data": { "deleted": true } }`. L'appli efface ensuite sa session locale.

## 4. `POST /api/v1/activity`

Corps vide (`{}`). Enregistre l'activité du membre pour aujourd'hui (`record_member_activity`, une
fois par jour et par instance, comme `src/lib/supabase/activity.ts`). Sans cet appel, un membre qui
n'utilise que l'appli serait compté comme inactif et son compte supprimé au bout de 2 ans.

L'appli l'appelle au démarrage et à chaque retour au premier plan (au plus une fois par jour côté appli).

Réponse : `{ "ok": true, "data": { "recorded": true } }`.

## 5. Ce que la base garantit, quel que soit le client

Ajouté par la migration `20261206000800_mobile_api.sql` :

- **Registre des médias vérifiés** (`private.verified_media`) : `post_media.path`, `messages.media_path`,
  `profiles.avatar_path` et `communities.avatar_path` n'acceptent, pour un membre (auth.uid() non nul),
  qu'un fichier inscrit au registre, du bon bucket, appartenant à ce membre. Erreur : `invalid_media`.
  Le constat B2 de l'audit (`docs/SECURITE.md`) est ainsi fermé.
- **Filtre de contenu** (règle 1.2 de l'App Store : « A method for filtering objectionable material
  from being posted to the app ») : liste de termes `public.moderation_terms`, texte normalisé
  (minuscules, accents et séparateurs retirés, chiffres-leurres courants remplacés), comparaison par
  mot entier. Appliqué aux posts, commentaires, messages, offres, profils (pseudo, nom, bio) et
  groupes. Erreur : `content_filtered`, traduite par `humanizeError()` en un message neutre. La liste
  est gérée par la modération (service_role) ; elle n'est pas lisible par les membres.

## 6. Ce qui ne passe PAS par l'API

| Besoin | Comment l'appli fait |
|---|---|
| Connexion | Supabase Auth : `signInWithIdToken` (Apple, Google), `signInWithOtp` + `verifyOtp` (code reçu par e-mail) |
| Inscription (pseudo, âge, CGU) | `update` sur `profiles`, comme `completeOnboarding` (triggers d'horodatage en base) |
| Export des données | `rpc('export_my_data')`, puis partage du fichier JSON |
| Suppression d'un post ou d'un message | `delete` RLS. Les fichiers devenus orphelins sont purgés par la tâche quotidienne (`/api/cron/retention`, orphelins de plus de 24 h) |
| Signalement, blocage | `insert` sur `reports`, `rpc('block_user')` |
| Temps réel | Supabase Realtime, tables `messages` et `notifications` (voir `src/lib/messages/realtime.ts`) |
