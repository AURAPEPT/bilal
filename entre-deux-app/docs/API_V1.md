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
État : implémenté et testé le 10/12/2026 (`npm run test:v1`). Écarts avec la première version : § 7.

## 1. Règles communes

- **Ordre des contrôles** : méthode (405), puis jeton (401/503), puis corps (413, 415, 400), puis règles
  de la route. Une requête sans jeton reçoit donc 401 même si son corps est faux.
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
| 401 | `not_authenticated` | En-tête absent ou autre que `Bearer`, jeton invalide, expiré ou d'un compte supprimé (l'appli rafraîchit la session et réessaie une fois) |
| 403 | `forbidden` | Compte suspendu, fichier dans le dossier d'un autre membre, pseudo de confirmation faux |
| 405 | `method_not_allowed` | Méthode autre que `POST` (en-tête `Allow: POST`) |
| 413 | `payload_too_large` | Corps > 16 Kio |
| 415 | `unsupported_media_type` | `Content-Type` autre que JSON |
| 422 | `invalid_media` | Fichier absent, type réel non accepté, ou différent du type annoncé (le fichier est supprimé) |
| 429 | `rate_limited` | Limite de débit atteinte |
| 500 | `server_error` | Erreur interne (jamais de détail technique dans `message`) |
| 503 | `unavailable` | Configuration serveur manquante (`SUPABASE_SERVICE_ROLE_KEY`), ou Supabase Auth injoignable pendant la vérification du jeton : **ne pas déconnecter** la personne, réessayer plus tard |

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

Erreurs propres à la route :

| HTTP | `error` | Quand | Fichiers |
|---|---|---|---|
| 400 | `invalid_request` | Chemin hors format, doublon, nombre de `expected` ≠ nombre de `paths`, plusieurs fichiers ou une vidéo pour `avatars` / `message-media`, vidéo accompagnée d'autres fichiers | intacts |
| 403 | `forbidden` | Un chemin est dans le dossier d'un autre membre ; compte suspendu (message « suspendu ») | intacts |
| 422 | `invalid_media` | Fichier absent de Storage ; type réel non accepté par le bucket ; type réel différent de `expected` ; fichier remplacé pendant la vérification | **tous** supprimés, sauf s'ils sont absents |
| 429 | `rate_limited` | Plus de 120 fichiers vérifiés en une heure par ce membre | intacts : réessayer plus tard |
| 500 / 503 | `server_error` / `unavailable` | Panne | intacts |

Effets :
- **Tout ou rien** : si un seul fichier est refusé, aucun n'est inscrit, et tous sont supprimés.
- Chaque fichier valide est inscrit dans `private.verified_media` (bucket, chemin, propriétaire, type
  réel, empreinte `id`/`version` de Storage, date). En base, un trigger refuse de rattacher un fichier
  non inscrit (voir §5).
- Une fois inscrit, le fichier est **figé**. Personne ne peut le remplacer : ni upsert, ni suppression
  suivie d'un nouvel envoi au même nom, ni URL signée d'envoi. Pour changer de photo, l'appli envoie un
  nouveau fichier sous un nouveau nom `uuid.ext`.
- Revérifier un fichier déjà inscrit renvoie 200, et compte dans la limite horaire.
- Un fichier inscrit mais jamais rattaché est retiré du registre au bout de 24 h. Le fichier lui-même
  est supprimé par la purge des orphelins.
- Le site appelle la même logique (`verifyAndRegisterMedia`, `src/lib/media/verify.ts`) : un seul chemin
  de vérification.
- Ordre conseillé côté appli :
  1. envoyer les fichiers dans Storage ;
  2. appeler `media/verify` ;
  3. sur 200, insérer le post (ou le message, ou l'avatar) avec les mêmes chemins.

  Sur 422, demander à la personne de choisir un autre fichier.

## 3. `POST /api/v1/account/delete`

Requête :

```json
{ "confirmation": "<pseudo exact du compte>", "appleAuthorizationCode": "<facultatif>" }
```

- Même code que la Server Action `deleteAccount` : `deleteAccountForUser` (`src/lib/account/delete.ts`).
  Le pseudo saisi doit être celui du compte, puis viennent `auth.admin.deleteUser` et le nettoyage des
  fichiers orphelins.
- `confirmation` : 1 à 60 caractères. Les espaces autour, les majuscules et un `@` initial sont ignorés,
  comme sur le site.
- Erreurs : 400 si `confirmation` est vide ; 403 (`forbidden`, « Ce n’est pas ton pseudo… ») s'il est
  faux ; 500 ou 503 si la suppression échoue (le compte existe encore, l'appli peut réessayer).
- `appleAuthorizationCode` : si le compte est lié à « Se connecter avec Apple », l'appli redemande une
  connexion Apple juste avant la suppression et transmet le code d'autorisation obtenu. Le serveur
  l'échange puis révoque le jeton auprès d'Apple (« Sign in with Apple REST API », `/auth/revoke`), si
  les variables `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` et `APPLE_CLIENT_IDS` sont posées.
  La suppression du compte n'échoue jamais à cause d'Apple (révocation au mieux, journalisée sans
  identifiant). La réponse ne dit pas si la révocation a réussi.
- Besoin vérifié dans la documentation Apple :
  - actualité du 24 mai 2022 : « If your app offers Sign in with Apple, you'll need to use the Sign in with
    Apple REST API to revoke user tokens when deleting an account »
    ([developer.apple.com/news/?id=12m75xbj](https://developer.apple.com/news/?id=12m75xbj)) ;
  - page « Revoke tokens » : il faut un refresh token ou un access token, et « If you don't have either
    token for the user, you can generate tokens when validating an authorization code ».
- Le serveur ne garde aucun jeton Apple : l'appli doit donc fournir un code d'autorisation **récent**.
  Il est à usage unique et valable 5 minutes (« Generate and validate tokens »).
- Le serveur n'utilise le code que si le compte a une identité Apple. Le `sub` du jeton obtenu doit
  être celui de cette identité, sinon rien n'est révoqué. Les `client_id` de `APPLE_CLIENT_IDS` sont
  essayés dans l'ordre.

Réponse : `{ "ok": true, "data": { "deleted": true } }`. L'appli efface ensuite sa session locale.

## 4. `POST /api/v1/activity`

Corps `{}`, ou corps vide sans `Content-Type`. Tout autre champ donne 400, un autre `Content-Type` donne
415. Enregistre l'activité du membre pour aujourd'hui (`record_member_activity`, une
fois par jour et par instance, comme `src/lib/supabase/activity.ts`). Sans cet appel, un membre qui
n'utilise que l'appli serait compté comme inactif et son compte supprimé au bout de 2 ans.

L'appli l'appelle au démarrage et à chaque retour au premier plan (au plus une fois par jour côté appli).

Réponse : `{ "ok": true, "data": { "recorded": true } }`, y compris si l'activité du jour était déjà
enregistrée. Erreurs : 503 si la clé serveur manque, 500 si l'écriture échoue ; l'appli peut ignorer
ces deux cas et réessayer au prochain retour au premier plan.

## 5. Ce que la base garantit, quel que soit le client

Ajouté par la migration `20261206000800_mobile_api.sql` :

- **Registre des médias vérifiés** (`private.verified_media`) : `post_media.path`, `messages.media_path`,
  `profiles.avatar_path` (seulement s'il change) et `communities.avatar_path` n'acceptent, pour un membre
  (auth.uid() non nul), qu'un fichier inscrit au registre, du bon bucket, appartenant au membre qui fait
  la modification, encore présent avec la même empreinte. Erreur : `invalid_media`,
  traduite par `humanizeError()`. Le serveur (service_role) n'est pas contrôlé. Le constat B2 de l'audit
  (`docs/SECURITE.md`) est ainsi fermé.
- **Fichier vérifié figé** : trigger sur `storage.objects` (voir §2).
- **Filtre de contenu** (règle 1.2 de l'App Store : « A method for filtering objectionable material
  from being posted to the app ») : liste de termes `public.moderation_terms`, texte normalisé
  (minuscules, accents et séparateurs retirés, chiffres-leurres courants remplacés), comparaison par
  mot entier. Appliqué à l'insertion et à chaque modification du texte :

  | Table | Champs filtrés |
  |---|---|
  | `posts`, `comments`, `messages` | `body` |
  | `job_offers` | titre, entreprise, ville, salaire, lien, description, contact |
  | `profiles` | pseudo, nom affiché, bio, recherche, ville |
  | `communities` | adresse (`slug`), nom, description |
  | `conversations` | titre |

  Erreur PostgREST : `message = "content_filtered"` (code SQL `P0001`), `hint = "<table>.<colonne>"`. Le
  `hint` sert seulement à mettre le bon champ en évidence dans l'appli, jamais à afficher le terme.
  Message à afficher (`src/lib/errors.ts`) : « Ton texte contient un terme refusé par nos règles.
  Reformule-le. » La liste est gérée par la modération (service_role) et n'est pas lisible par les
  membres. Les CGU et les règles de la communauté décrivent ce filtre (DSA art. 14).

## 6. Ce qui ne passe PAS par l'API

| Besoin | Comment l'appli fait |
|---|---|
| Connexion | Supabase Auth : `signInWithIdToken` (Apple, Google), `signInWithOtp` + `verifyOtp` (code reçu par e-mail) |
| Inscription (pseudo, âge, CGU) | `update` sur `profiles`, comme `completeOnboarding` (triggers d'horodatage en base) |
| Export des données | `rpc('export_my_data')`, puis partage du fichier JSON |
| Suppression d'un post ou d'un message | `delete` RLS. Les fichiers devenus orphelins sont purgés par la tâche quotidienne (`/api/cron/retention`, orphelins de plus de 24 h) |
| Signalement, blocage | `insert` sur `reports`, `rpc('block_user')` |
| Temps réel | Supabase Realtime, tables `messages` et `notifications` (voir `src/lib/messages/realtime.ts`) |

## 7. Écarts par rapport à la première version de ce contrat

| Écart | Raison |
|---|---|
| Code `method_not_allowed` (405) ajouté au tableau des erreurs | Le 405 était prévu, sans code `error`. |
| `media/verify` : chemin mal formé → 400, chemin d'un autre membre → 403 (et non 422) | Rien n'est supprimé dans ces deux cas. Supprimer sur un chemin fourni par le client serait dangereux. |
| `media/verify` : 429 au-delà de 120 fichiers par heure et par membre ; les fichiers sont gardés | La vérification lit Storage avec la clé serveur : il faut une limite. |
| `media/verify` : tout ou rien, un fichier inscrit est figé | Fermer l'écrasement d'un fichier déjà vérifié par son propriétaire (upsert, URL signée). |
| Filtre étendu à `profiles.job_search`, `profiles.city`, `communities.slug`, `job_offers` (tous les champs texte) et `conversations.title` | Ce sont aussi des textes publics ou partagés écrits par les membres. |
| Purge du registre : une entrée encore rattachée (post, message, avatar) est gardée, même après 24 h | Sinon le fichier redeviendrait remplaçable. |
| `activity` : corps vide accepté ; 500 / 503 possibles | Plus simple pour l'appli ; erreurs explicites plutôt qu'un faux succès. |
| `account/delete` : 400 si `confirmation` est vide, 403 s'il est faux | Même distinction que la Server Action. |
| 503 aussi quand Auth est injoignable | Une panne ne doit pas déconnecter la personne. |

## 8. Développement de l'appli contre la pile locale

- Lancer la pile (`npm run stack:up`) puis le site (`npx next start` sur un build fait avec `.env.e2e`,
  voir `docs/TESTING.md`). Routes : `http://localhost:3000/api/v1/…`. Supabase :
  `http://127.0.0.1:54321` et la clé anon de `.env.e2e`.
- Connexion par code : `signInWithOtp({ email })`, puis `verifyOtp({ email, token, type: 'email' })`. Le
  code a 6 chiffres et peut commencer par 0 : à garder en texte. Il est valable 1 heure et ne sert
  qu'une fois ; une 2e utilisation donne l'erreur Auth `otp_expired`. Le même appel marche pour un
  nouveau compte et un compte existant.
- Les e-mails ne partent pas : ils sont capturés par le puits SMTP local. Lire le code avec
  `GET http://127.0.0.1:54324/messages/latest?to=<adresse>`, champ `otp` (`verifyLinks` pour le lien).
  N'importe quelle adresse convient, par exemple `…@entre-deux.test`.
- Une adresse ne peut redemander un e-mail qu'après 1 seconde en local. Sur Supabase, c'est 60 secondes
  par défaut : prévoir un bouton « Renvoyer le code » avec compte à rebours.
- Apple et Google ne sont pas disponibles en local.
