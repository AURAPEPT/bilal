# Sécurité — Entre-Deux

État au 10 décembre 2026 : audit de la phase 3, puis ajout de l'API `/api/v1` de l'appli iPhone
(migration `20261206000800_mobile_api.sql`). Ce document décrit le modèle de sécurité, les constats de
l'audit et leur suite, puis ce que l'éditeur doit faire avant la mise en ligne.

## 1. Modèle de sécurité

**Connexion.** Supabase Auth : Google, Apple, lien par e-mail (PKCE, ou `token_hash` pour ouvrir le lien
sur un autre appareil). Côté serveur, l'identité vient toujours de `auth.getUser()` (jeton vérifié par
Supabase), jamais du contenu brut du cookie. Le proxy (`src/proxy.ts`) rafraîchit la session, mais chaque
page et chaque Server Action revérifie la session elle-même. Cookies de session : `SameSite=Lax`, et
`Secure` dès que le site est servi en HTTPS (`supabaseCookieOptions()`).

**Données.** Toutes les tables sont sous RLS (Row Level Security) PostgreSQL. Les droits d'écriture sont
donnés colonne par colonne. Les colonnes sensibles des profils (date de suspension, acceptation des CGU,
attestation d'âge) ne sont lisibles que par le membre lui-même, via `my_profile()`. Les fonctions
`security definer` fixent `search_path = ''`. La clé `service_role` n'est lue que côté serveur
(`src/lib/supabase/admin.ts`) et n'est utilisée que dans :
`api/cron/retention`, `actions/admin.ts` (modération, après contrôle du rôle), `actions/notices.ts`
(formulaire public), `account/delete.ts` (suppression du compte, site et appli), `media/cleanup.ts`,
`media/verify.ts` (site et `POST /api/v1/media/verify`), `moderation/queries.ts`, `moderation/storage.ts`
et `supabase/activity.ts` (site et `POST /api/v1/activity`).

**Fichiers.** Chaque membre n'écrit que dans son dossier `{uid}/`, sous un nom `uuid.ext`. Les buckets
limitent les types et la taille. Avant d'enregistrer un post, un message ou un avatar, le serveur lit
les premiers octets du fichier pour vérifier son type réel (`src/lib/media/verify.ts`, appelé par les
Server Actions et par `POST /api/v1/media/verify`). Le fichier est alors inscrit dans un registre
(`private.verified_media`), et la base n'accepte qu'un fichier inscrit (voir B2). Les médias des posts
et des messages sont privés (URL signées). Un fichier figé comme preuve de modération n'est pas
supprimable par son propriétaire.

**Fichier vérifié = fichier figé.** Un trigger sur `storage.objects`
(`storage_objects_verified_lock`) refuse, pour tous les rôles :
- un nouvel envoi sous le nom d'un fichier inscrit (upsert, suppression puis renvoi, URL signée
  d'envoi obtenue avant la vérification) ;
- tout changement de version, d'identifiant ou de nom de ce fichier.

Ce trigger est nécessaire parce que Storage « skips policy checks for … uploads through a signed URL »
([documentation Supabase, Storage access control](https://supabase.com/docs/guides/storage/security/access-control)) :
une politique RLS ne suffirait pas. Supabase autorise les triggers sur `storage.objects` (« Create RLS
policies and database triggers on the following tables: … storage.objects »,
changelog [« Restricting Access on Auth, Storage, and Realtime Schemas on April 21, 2025 »](https://supabase.com/changelog/34270-restricting-access-on-auth-storage-and-realtime-schemas-on-april-21-2025)).
À vérifier sur le projet hébergé : la pile locale reproduit l'API Storage, pas le service de Supabase.

Le registre garde aussi l'empreinte du fichier (`id` et `version` de `storage.objects`), lue **avant**
la lecture de son contenu :
- l'inscription est refusée si le fichier a été remplacé pendant la vérification ;
- le rattachement est refusé si l'empreinte ne correspond plus.

Les entrées inutiles (fichier jamais rattaché après 24 h, ou disparu) sont purgées chaque jour par
`purge_verified_media()`.

**Formulaires et actions.** Toutes les entrées passent par zod. Next.js compare l'en-tête `Origin` des
Server Actions à l'hôte de la requête pour bloquer les requêtes intersites (documentation Next :
`node_modules/next/dist/docs/app/api-reference/config/next-config-js/serverActions.md`). La
déconnexion (`POST /auth/deconnexion`) a son propre contrôle d'origine. Les redirections `?next=`
n'acceptent qu'un chemin interne.

**Abus.** Des limites de débit en base couvrent les posts, commentaires, messages, demandes d'ami,
offres, groupes, signalements, « j'aime » et la vérification de fichiers (120 par heure et par membre).
Un filtre de termes refuse à l'envoi les textes de membres qui contiennent une injure haineuse ou une
menace explicite de `public.moderation_terms`, même déguisée (`content_filtered`, voir
`docs/CONFORMITE.md` D6). Le serveur (service_role) n'est pas filtré. Le formulaire public `/signaler` combine :
- un champ « pot de miel » ;
- un jeton signé à usage unique ;
- un délai minimal de remplissage ;
- trois limites : 300 notices par 24 h sur tout le site, 3 par adresse e-mail et 5 par connexion.

Pour la limite par connexion, le serveur garde une empreinte HMAC de l'adresse IP : jamais l'IP en clair,
jamais liée à la notice, effacée sous 48 h.

**Temps réel.** Seules `messages` et `notifications` sont publiées. Supabase n'applique pas la RLS aux
événements `DELETE` (ils ne transmettent que la clé primaire), d'où l'exclusion de `conversation_members`.

**API de l'appli iPhone** (`/api/v1/*`, contrat `docs/API_V1.md`) :
- authentification par `Authorization: Bearer`, vérifiée par `auth.getUser(token)` ;
- client Supabase lié au jeton (RLS du membre), sans cookie ;
- routes exclues du proxy : ni redirection ni cookie ;
- corps JSON de 16 Kio au plus, schéma zod strict, sans CORS ;
- erreurs sans détail technique, réponses `no-store`.

La suppression de compte (`account/delete.ts`) est partagée avec la Server Action et exige le pseudo.
Si le compte est lié à Apple, le serveur peut révoquer ses jetons « Se connecter avec Apple » avec une
clé `.p8` (variables `APPLE_*`, serveur uniquement). Le secret client est un JWT ES256 signé avec
`node:crypto`. La révocation se fait au mieux : elle ne bloque jamais la suppression, et le journal ne
contient aucun identifiant. Apple demande d'« use the Sign in with Apple REST API to revoke user tokens
when deleting an account » ([actualité du 24 mai 2022](https://developer.apple.com/news/?id=12m75xbj)).

**En-têtes HTTP** (`next.config.ts`) : CSP, HSTS 2 ans, `X-Content-Type-Options: nosniff`,
`frame-ancestors 'none'` et `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.

## 2. Audit de la phase 3 : constats et suite donnée

| Réf. | Constat | Gravité | Suite |
|---|---|---|---|
| H1 | Formulaire `/signaler` détournable : le nom saisi était repris dans l'e-mail envoyé à une adresse libre (relais de spam), un jeton expiré était remplacé par un jeton antidaté, et aucune limite ne visait un expéditeur précis. | Haute | **Corrigé** : e-mails sans texte libre, jeton à usage unique non antidaté, limites par e-mail et par connexion (migration `20261204000700`). |
| M1 | Redirection ouverte : `/.//site.tld` ou `/%2e//site.tld` devenait `//site.tld` une fois l'URL normalisée. | Moyenne | **Corrigé** dans `safeNextPath` et dans le proxy, testé. |
| M2 | Le propriétaire d'un fichier pouvait supprimer une preuve figée par la modération (copie du contenu signalé). | Moyenne | **Corrigé** : `is_own_media_evidence()` dans les politiques de suppression. |
| M3 | L'avatar d'un groupe pouvait pointer vers le fichier d'un autre membre, qui survivait alors à la suppression de son compte. | Moyenne | **Corrigé** : trigger `communities_avatar_guard`. |
| M4 | Les `DELETE` Realtime de `conversation_members` échappaient à la RLS : on pouvait voir les départs de conversations dont on n'est pas membre. | Moyenne | **Corrigé** : table retirée de la publication, ajout à un groupe signalé par la notification `conversation_added`. |
| B1 | Date de suspension, acceptation des CGU et attestation d'âge des autres membres lisibles par l'API. | Basse | **Corrigé** : droits de lecture par colonne et `my_profile()`. |
| B2 | Un membre qui appelle l'API directement peut rattacher un fichier de son dossier à son post sans la vérification du type réel faite par l'application. | Basse | **Corrigé** le 10/12/2026 (migration `20261206000800`). Un trigger exige un fichier inscrit au registre des médias vérifiés, du bon bucket, à ce membre, avec la même empreinte. Il couvre `post_media`, `messages.media_path`, `profiles.avatar_path` et `communities.avatar_path`. Un fichier inscrit ne peut plus être remplacé : trigger sur `storage.objects`, URL signées comprises. |
| B3 | Cookies de session sans l'attribut `Secure`. | Basse | **Corrigé**. |
| B4 | Connexion forcée : un lien `token_hash` envoyé par un tiers connecte la victime au compte de ce tiers. | Basse | **Accepté** pour l'instant. Piste : une page intermédiaire avec un bouton « Se connecter » (POST), qui éviterait aussi que les antivirus de messagerie consomment le lien. |
| B5 | Le message d'erreur d'une demande d'ami vers un compte bloqué différait des autres. | Basse | **Corrigé** : message neutre. |
| B6 | Tout membre pouvait lister le bucket des avatars, donc les identifiants de tous les comptes. | Basse | **Corrigé** : chacun ne liste que son dossier ; l'affichage passe par l'URL publique. |
| B7 | CSP avec `script-src 'unsafe-inline'`. | Basse | **Accepté** : la documentation de Next indique que le prérendu partiel (PPR) est incompatible avec une CSP à nonce (`node_modules/next/dist/docs/app/guides/content-security-policy.md`). Piste : la CSP par empreintes (SRI), expérimentale dans Next. Le site ne charge aucun script tiers. |
| B8 | `/admin` répond 200 (avec le contenu de la page 404) à un non-modérateur, à cause du rendu en flux. | Info | **Accepté** : aucune donnée n'est servie, la page n'est pas indexée. |

## 3. Tests

- Base de données : `bash scripts/test-db.sh`, 15 scénarios et 1 320 vérifications, dont
  `98_security.sql` pour les correctifs ci-dessus et `99_mobile_api.sql` (registre, fichiers figés,
  limite, filtre de termes).
- API (RLS, Auth, Storage) : `npm run test:api`, sur la pile locale (`docs/TESTING.md`), dont
  `mobile-api.spec.ts` (écrasement d'un fichier vérifié, y compris par URL signée ; filtre).
- Routes `/api/v1` et révocation Apple (contre un faux serveur Apple local) : `npm run test:v1`.
- Navigateur (parcours, accessibilité) : `docs/TESTING.md`.

Non testable en local : la connexion Google et Apple, la révocation auprès du vrai serveur Apple,
Realtime (pas d'émulateur dans la pile locale), les en-têtes posés par Vercel, le trigger sur
`storage.objects` face au vrai service Storage de Supabase.

## 4. Avant la mise en ligne (éditeur)

1. **Secrets.** `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` (16 caractères ou plus) et, pour l'appli,
   `APPLE_PRIVATE_KEY` uniquement dans les variables d'environnement Vercel, jamais avec le préfixe
   `NEXT_PUBLIC_`. Changer la clé
   `service_role` invalide les formulaires `/signaler` déjà ouverts : c'est sans conséquence.
2. **Pare-feu.** Ajouter une limitation de débit par IP sur `/signaler`, `/connexion`, `/auth/*` et `/api/v1/*`
   (Vercel Firewall ou équivalent ; vérifier ce que comprend l'offre choisie). Les limites en base
   protègent les données, pas la capacité du serveur.
3. **Supabase Auth.** URL du site et liste blanche des redirections réduite à
   `${SITE_URL}/auth/callback`. Garder les limites d'envoi d'e-mails par défaut, ou les baisser.
   Désactiver les méthodes de connexion non utilisées (mot de passe, téléphone).
4. **Adresse IP.** Le site lit `x-forwarded-for`, puis `x-real-ip`. Vercel réécrit `X-Forwarded-For`
   « pour empêcher l'usurpation d'IP » ([documentation](https://vercel.com/docs/headers/request-headers)).
   Ailleurs, `next start` garde la valeur envoyée par le client : derrière un autre proxy ou CDN,
   vérifier qu'il écrase cet en-tête, sinon la limite de 5 signalements par connexion est contournable.
5. **Contact sécurité.** Publier une adresse pour signaler une faille, par exemple
   `/.well-known/security.txt` (RFC 9116). Elle n'est pas créée ici, faute d'adresse : à compléter.
6. **Surveillance.** Activer les alertes Vercel et Supabase (erreurs 5xx, échecs de la tâche
   `/api/cron/retention`).
