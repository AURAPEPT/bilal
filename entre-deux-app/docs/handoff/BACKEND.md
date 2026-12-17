# Passation BACKEND (à lire avant d'écrire une requête Supabase)

État : migrations `supabase/migrations/*.sql` (8 fichiers) + `bash scripts/test-db.sh` vert (15 fichiers, 1320 vérifications, au 10/12/2026).
Types : `src/lib/database.types.ts` (format CLI : `Tables<'x'>`, `TablesInsert`, `TablesUpdate`, `Enums`, `Constants`). **C'est la référence des noms de colonnes** : lisez-le.

## Écarts par rapport à ARCHITECTURE.md
- Compteurs dénormalisés : `posts.like_count`, `posts.comment_count`, `communities.member_count`, `job_offers.interest_count` (maintenus par triggers, ne pas les écrire).
- `conversations.dm_key`, `conversations.last_message_at` ; `post_media.owner_id` ; `profiles.age_attested_at`, `profiles.suspended_until`, `created_at`, `updated_at`.
- FK `set null` à la suppression d'un compte : `owner_id`, `created_by`, `reporter_id`, `target_user_id`, `resolved_by`, `moderator_id` → **les jointures vers `profiles` peuvent renvoyer null** (compte supprimé ou bloqué) : affichez « Compte supprimé ».
- `posts.body` et `messages.body` ont le défaut `''` (média seul autorisé).
- Enums : `notification_type` inclut `conversation_added`, `moderation`, `report_resolved` ; `moderation_action_type` inclut `suspension_lifted` ; `report_status` = `open|actioned|dismissed`.
- `reports.target_user_id` (rempli serveur) ; `moderation_actions.report_id`, `suspended_until`, `content_snapshot`.
- DSA (partie A) : `moderation_actions.ground_type` (`moderation_ground_type` = `illegal|terms`, obligatoire), `ground_reference` (1–300, obligatoire), `automated` (défaut false), `legal_hold` (**illisible par les membres** : lire avec la RPC `moderation_action_holds(action_ids uuid[])` → `(id, legal_hold)`, modérateurs) ; `reports.authorities_notified_at`, `authorities_note` (≤ 300), `legal_hold` (modifiables par un modérateur via `update()`, lisibles par le signaleur ; date future ramenée à now()) ; `public_notices.reason` = enum `notice_reason` (11 motifs), `decision_note` (1–2000, obligatoire pour quitter `open`), `acknowledged_at` / `decision_notified_at` (horodatés par la base à la première écriture, puis figés), `authorities_*`, `legal_hold` ; nom + e-mail obligatoires sauf motif `abus_sexuel_mineur` ; `resolved_at` posé par la base. `report_reason` gagne `moins_de_15_ans`, `terrorisme`, `abus_sexuel_mineur`, `vie_privee`, `usurpation`. `job_offers.company/city/description` obligatoires.
- Limites de débit en plus : 60 likes/min, 30 adhésions/h, 20 conversations de groupe/jour, 300 notices publiques/24 h (global).
- Schéma `private` (hors API) pour les fonctions internes, l'archive LCEN (`legal_retention`) et le suivi d'activité (`account_activity`, `active_member_months`, `monthly_active_members`).
- `public.moderation_evidence` + bucket `moderation-evidence` : **service_role seulement** (aucune politique). Preuves des contenus terroristes retirés (règl. 2021/784) : `moderation_action_id`, `removal_order_reference` (≤ 300), `content` (jsonb), `storage_paths` (≤ 20, chemin conseillé `{id}/{uuid}.{ext}` dans le bucket), `retain_until` (défaut +6 mois), `legal_hold`.

## RPC (security definer, `authenticated` uniquement) — erreurs dans `error.message`
Codes : `not_authenticated`, `not_onboarded`, `account_suspended`, `invalid_target`, `not_found`, `not_friends`, `invalid_members`, `too_many_members`, `invalid_conversation`, `slug_taken`, `already_friends`, `already_requested`, `request_pending`, `forbidden`, `invalid_media`, `invalid_report`, `invalid_suspension`, `invalid_moderator`, `rate_limited`, `content_filtered` (filtre de termes, sur tout `insert`/`update` de texte par un membre). **Traduisez chaque code en message français humain** (`humanizeError()` le fait).

| RPC | Retour | Notes |
|---|---|---|
| `respond_friend_request(request uuid, accept boolean)` | void | |
| `block_user(target uuid)` / `unblock_user(target uuid)` | void | bloquer supprime amitié + demandes |
| `username_available(name text)` | boolean | |
| `create_community(slug, name, description default '', visibility default 'public')` | uuid | `slug_taken`, `rate_limited` (3/j) |
| `join_community(cid uuid)` | `membership_status` | public → `active`, privée → `pending` |
| `get_or_create_dm(other_user uuid)` | uuid | amis + non bloqués sinon `not_friends` |
| `create_group_chat(title text, member_ids uuid[])` | uuid | 2–49 amis, 20/jour |
| `add_group_chat_members(conversation uuid, member_ids uuid[])` | void | |
| `leave_conversation(conversation uuid)` / `mark_conversation_read(conversation uuid)` | void | |
| `feed_page(before timestamptz, max int, only_friends boolean, before_id uuid, category post_category)` | setof posts | curseur `(created_at,id)`, `max` 1–50, **exclut les posts de communautés**, `category` filtre en base (combinable avec `only_friends`), security invoker (RLS) |
| `my_blocked_members()` | `(blocked_id, username, display_name, avatar_path, created_at)[]` | seulement les blocages faits **par moi** (jamais qui m'a bloqué) ; pour /parametres |
| `moderation_action_holds(action_ids uuid[])` | `(id, legal_hold)[]` | modérateurs (`forbidden` sinon) |
| `average_monthly_active_members()` | `(months_counted, first_month, last_month, average_active_members)[]` (1 ligne) | art. 24 §3 DSA, modérateurs + service_role ; moyenne des 6 derniers mois complets |
| `export_my_data()` | jsonb | fonctionne même suspendu ; inclut conversations (titre, créées par moi), groupes créés (`communities_owned`), activité (`activity`), suivi légal des signalements envoyés, décisions me visant (fondement, sans modérateur ni classement sans suite) |
| Aides : `are_friends`, `is_blocked_between`, `is_community_member`, `is_conversation_member` | boolean ou **NULL** si la question ne concerne pas l'utilisateur courant | |
| `my_community_role(cid)`, `current_user_onboarded()`, `is_active_user()`, `is_moderator()`, `can_view_post(post_id)`, `can_send_message(conversation_id)` | | |

## Modération (choix final)
Une décision = **INSERT dans `moderation_actions` avec la session du modérateur** (RLS : `moderator_id = auth.uid()` et `is_moderator()`). Un trigger applique tout dans la même transaction : retrait du contenu (profil : champs publics remis à zéro), suspension/levée, clôture des signalements, notification `report_resolved` au signaleur, notification `moderation` à la personne visée. `statement` obligatoire (1–2000), ainsi que `ground_type` et `ground_reference`. Journal non modifiable (sauf `legal_hold`), purgé après 1 an par la tâche quotidienne (sauf gel). Le service_role reste requis pour : insérer dans `public_notices`, supprimer les fichiers Storage d'un contenu retiré, supprimer un compte, lire `reports.resolved_by` / `moderation_actions.moderator_id`.
- `reports` et `moderation_actions` : **jamais `select('*')`** (permission denied) — listez les colonnes.
- Insérer un signalement : seulement `target_type`, `target_id`, `reason`, `details` (le snapshot est fait par trigger ; pas de signalement possible sur un contenu invisible).
- La personne visée ne voit pas les classements sans suite (`report_dismissed`).

## API du code
- `@/lib/auth` (server-only, mémoïsé par requête, `getUser()`) : `getSessionUser()`, `requireUser(nextPath?)` → redirige `/connexion?next=…`, `requireProfile()` → `{ user, profile }`, redirige `/bienvenue` si non onboardé (**ne pas l'appeler sur /bienvenue**). Lisent les cookies : **appeler sous `<Suspense>`**.
- `@/lib/supabase/server` : `createClient()` (async). `@/lib/supabase/client` : `createClient()` (singleton navigateur). `@/lib/supabase/admin` : `createAdminClient()` (server-only, service_role). `@/lib/supabase/env` : `getSupabaseEnv`, `requireSupabaseEnv`, `getSiteUrl()`.
- `src/proxy.ts` protège les routes (app) **en GET/HEAD seulement** : **chaque Server Action doit revérifier l'utilisateur** (`getSessionUser()` / `requireUser()`), et ne jamais faire confiance à un id envoyé par le client pour l'auteur.
- `@/lib/media/upload` (client) : `validateMedia(file, bucket)` → `{ok:true,kind,type}|{ok:false,error}` ; `prepareImage(file, {maxDimension?, maxBytes?})` (≤2048 px, ré-encodage canvas = EXIF/GPS supprimés, GIF intact) ; `uploadMedia(bucket, file)` → `{ path, kind, width?, height? }` (chemin `{uid}/{uuid}.{ext}`, erreurs en français affichables) ; `MEDIA_LIMITS`.
- `@/lib/media/signed` (server-only) : `signPaths('post-media'|'message-media', paths)` → `Record<path,url>` (1 h ; chemin refusé = absent).
- `@/lib/media/avatar` : `avatarUrl(path | null)`.
- **Suppression de compte** : `deleteAccountForUser({ user, confirmation, supabase, appleAuthorizationCode? })` (`@/lib/account/delete`, server-only), partagé par la Server Action `deleteAccount` et `POST /api/v1/account/delete`. Ne pas réécrire cette suite ailleurs. Méthode qu'elle applique : `auth.admin.deleteUser(uid)` d'abord (archive LCEN par trigger + cascade), puis supprimer par l'API Storage les fichiers de `rpc('list_orphan_media', { p_owner: uid, p_older_than: '0 seconds' })` (lignes `{ bucket_id, name }`). Effacer tout `{uid}/` supprimerait aussi l'avatar d'un groupe qu'il a créé (le groupe lui survit) et les médias conservés comme preuves. Un fichier oublié est rattrapé par la tâche quotidienne (orphelins > 24 h).
- `@/lib/email/send` (server-only) : `sendEmail({ to, subject, text, replyTo? })` → `{ ok: true } | { ok: false, error }` (ne lève jamais ; codes `not_configured`, `invalid_recipient`, `invalid_message`, `send_failed`), `isEmailConfigured()`. Texte brut, un destinataire, TLS exigé hors local, aucune adresse ni contenu journalisé. Variables `SMTP_HOST/PORT/USER/PASS/FROM`.
- Activité : `requireProfile()` enregistre, après la réponse (`after()`) et au plus une fois par jour, l'activité du membre (RPC service_role `record_member_activity`) — comptes inactifs + destinataires actifs. Rien à faire côté pages.
- Tâche quotidienne `GET /api/cron/retention` (Vercel Cron, `Authorization: Bearer ${CRON_SECRET}`, `vercel.json` 03:17 UTC) : `run_retention()`, suppression des comptes inactifs prévenus, prévenances par e-mail, fichiers orphelins. RPC service_role : `run_retention()`, `list_orphan_media(p_older_than, p_owner, p_limit)`, `claim_inactive_accounts_to_warn(p_limit)`, `mark_inactivity_warned(p_user_ids)`, `inactive_accounts_to_delete(p_limit)`.

## Médias vérifiés et filtre de termes (migration `20261206000800_mobile_api.sql`)
- **Rattacher un fichier** (`post_media.path`, `messages.media_path`, `profiles.avatar_path`, `communities.avatar_path`) : en session membre, seul un fichier inscrit dans `private.verified_media` est accepté (bon bucket, ce membre, même empreinte `id`/`version` que dans `storage.objects`). Sinon `invalid_media`. Le service_role n'est pas contrôlé.
- **Inscrire** : toujours par `@/lib/media/verify` (`verifyUploadedMedia`, `verifyUploadedMediaList`, `verifyAndRegisterMedia`), jamais à la main. RPC service_role :
  - `begin_media_verification(p_owner, p_bucket, p_names)` : limite de 120 fichiers par heure et par membre (`rate_limited`), empreintes ;
  - `register_verified_media(p_owner, p_bucket, p_items)` : `invalid_media` si un fichier a changé.
- **Fichier inscrit = figé** : trigger `storage_objects_verified_lock`. Aucun rôle ne peut le remplacer (upsert, suppression puis renvoi, URL signée) ni le renommer. Pour changer un avatar, envoyer un NOUVEAU fichier (nouveau nom).
- **Purge** : `purge_verified_media()` (service_role), appelée par `/api/cron/retention`. Elle efface les entrées non rattachées depuis plus de 24 h ou dont le fichier a disparu.
- **Filtre de termes** :
  - triggers AFTER sur `posts.body`, `comments.body`, `messages.body`, `job_offers` (titre, entreprise, ville, salaire, lien, description, contact), `profiles` (pseudo, nom, bio, recherche, ville), `communities` (adresse, nom, description) et `conversations.title` ;
  - erreur `content_filtered`, avec le champ en cause dans `hint` (`table.colonne`) ;
  - ne s'applique qu'aux membres (pas au service_role, ni aux écritures faites par un trigger), et seulement si le texte change.
- **Ajouter un terme** (modération, avec la clé service_role : SQL Editor de Supabase ou `rest/v1/moderation_terms`) :
  ```sql
  insert into public.moderation_terms (term, note) values ('expression exacte', 'pourquoi');
  insert into public.moderation_terms (term, note) values ('racine*', 'préfixe : racine, racines, racinette…');
  ```
  - La forme normalisée et le motif sont calculés par la base. Un doublon est refusé.
  - Un `*` final fait un préfixe. Sinon, le terme est comparé mot à mot et les lettres répétées sont tolérées.
  - Ajouter seulement des termes qui n'ont aucun usage légitime (ni nom propre, ni mot courant) : un terme trop large bloque aussi les témoignages.
  - Tester avec `select private.normalize_filter_text('…')` et `select private.contains_filtered_term('…')`.
  - Retirer un terme : `delete from public.moderation_terms where normalized = private.normalize_filter_text('…');`.
- Types : `moderation_terms` et les trois RPC sont dans `src/lib/database.types.ts`, ajoutés à la main (pas de génération CLI disponible).

## CSP
Statique dans `next.config.ts` (nonce incompatible avec cacheComponents/PPR) : `script-src 'self' 'unsafe-inline'`, images/médias Supabase + `blob:` (+ `data:` images), `connect-src` Supabase https+wss, `frame-ancestors 'none'`, etc. **N'utilisez aucun script, iframe, police ou image d'un autre domaine** sans le signaler.

## Limites connues (pour la phase 3)
Réglé en phase 3 (coordinateur, voir `docs/SECURITE.md`) : colonnes sensibles de `profiles` réservées au membre (`my_profile()`), limites par e-mail et par connexion sur les notices publiques. Restent : métadonnées vidéo non nettoyées ; exclusion d'une communauté ≠ bannissement ; limitation de débit par IP à configurer au lancement (pare-feu Vercel).
