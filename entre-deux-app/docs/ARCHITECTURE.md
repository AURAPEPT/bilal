# Entre-Deux — architecture (source de vérité pour tous les contributeurs)

Réseau social d'entraide pour les jeunes (Gen Z) en recherche d'emploi, en France.
Langue de l'interface : **français**, tutoiement, ton direct et bienveillant (jamais condescendant, pas de « cringe »).

## 1. Exigences

Fonctionnelles
- Comptes via **Google** (Gmail) et **Apple** (OAuth, Supabase Auth). Lien magique e-mail en secours.
- Onboarding : pseudo unique, nom affiché, avatar, métier recherché, ville, case « j'ai 15 ans ou plus » + acceptation CGU/confidentialité.
- Fil de posts : texte (≤ 1000 car.), jusqu'à 4 médias (photos ou 1 vidéo), catégorie (tip, discut, sortie, moral), visibilité (`public` = tous les membres connectés, `friends` = amis seulement). Likes, commentaires, partage (copie de lien), suppression par l'auteur.
- **Bons plans taff** : offres intérim / CDD / CDI / alternance / saisonnier, filtres, bouton « intéressé·e ».
- **Amis** : demandes, acceptation/refus, liste, recherche de membres.
- **Messages privés** 1:1 (uniquement entre amis) et **groupes de discussion** (créés parmi ses amis), temps réel, envoi de photo.
- **Groupes / communautés** (`communities`) publiques ou privées, avec leur propre fil ; demande d'adhésion pour les privées.
- Notifications (demande d'ami, ami accepté, like, commentaire, invitation/demande de groupe).
- Sécurité / modération : signalement de tout contenu, blocage d'un membre (le bloqué ne voit plus rien et ne peut plus écrire), limites de débit.
- RGPD : export de ses données (JSON), suppression définitive du compte (données + fichiers), pages CGU / confidentialité (gabarits à faire valider par un juriste).

Non fonctionnelles
- Sécurité d'abord : **RLS sur toutes les tables**, aucun contenu lisible sans être connecté, clé `service_role` uniquement côté serveur (`import 'server-only'`).
- Mobile-first (la cible vit sur son téléphone), mode sombre par défaut + mode clair, accessible (cibles 44 px, contraste AA, focus visible).
- Échelle visée v1 : ≤ 50 k membres. Postgres managé Supabase suffit ; pas de cache applicatif.

Contraintes
- Next.js **16.5** (App Router, `cacheComponents: true`, `src/`), React 19, Tailwind CSS v4, TypeScript strict.
  **Cette version de Next diffère de vos connaissances** : lisez `node_modules/next/dist/docs/` avant d'écrire du code, en particulier
  `app/guides/authentication-with-cache-components.md`, `app/api-reference/file-conventions/proxy.md` (l'ancien `middleware.ts` s'appelle `proxy.ts`),
  `app/guides/data-security.md`, `app/guides/forms.md`, `app/guides/content-security-policy.md`, `app/getting-started/caching.md`.
- Supabase : `@supabase/supabase-js` 2.x + `@supabase/ssr` 0.12 (cookies). Validation : `zod`. Icônes : `lucide-react`. Utilitaire classes : `clsx` + `tailwind-merge` (`cn()`).
- Dépendances déjà installées. **N'ajoutez pas de dépendance** sans nécessité forte ; si vous le faites, dites-le dans votre rapport.

## 2. Vue d'ensemble

```
 Navigateur (Next client components)
   │  ├─ lecture/écriture via Server Components + Server Actions (session cookie → RLS)
   │  ├─ upload direct → Supabase Storage (RLS par dossier {uid}/)
   │  └─ abonnement Realtime (messages, notifications) → RLS appliquée
   ▼
 Next.js 16 (Vercel)  ── proxy.ts : rafraîchit la session, protège les routes (app)
   │  src/lib/supabase/server.ts  (client par requête, cookies)
   │  src/lib/supabase/admin.ts   (service_role, server-only : suppression de compte, export)
   ▼
 Supabase : Auth (Google, Apple, e-mail) · Postgres + RLS · Storage · Realtime
```

Mutations : **Server Actions** validées par zod, qui utilisent le client serveur de l'utilisateur (donc RLS appliquée) ;
les opérations multi-tables sensibles passent par des **fonctions RPC Postgres** `security definer` avec vérifications explicites (`auth.uid()`).
Lectures : Server Components (dynamiques, dans des `<Suspense>` comme l'exige cacheComponents) ; temps réel côté client.
Médias : buckets **privés** ; l'affichage passe par des URL signées (1 h) générées côté serveur avec la session de l'utilisateur (donc soumises à la RLS storage).

## 3. Modèle de données (schéma `public`)

Toutes les tables : RLS activée, `created_at timestamptz default now()`. Identifiants `uuid default gen_random_uuid()`.
Fonctions utilitaires (`security definer`, `stable`, `search_path = ''`) : `are_friends(a uuid, b uuid)`, `is_blocked_between(a uuid, b uuid)`,
`can_view_post(post_id uuid)`, `is_community_member(cid uuid, uid uuid)`, `is_conversation_member(cid uuid, uid uuid)`.

| Table | Colonnes principales | Lecture | Écriture |
|---|---|---|---|
| `profiles` | `id` (= auth.users.id, cascade), `username` (unique, `^[a-z0-9_]{3,20}$`), `display_name` (1–50), `avatar_path`, `bio` (≤160), `job_search` (≤60), `city` (≤50), `status` (`en_recherche`/`en_formation`/`en_poste`/`autre`), `onboarded_at`, `terms_accepted_at`, `updated_at` | membres connectés non bloqués | soi-même (pas `id`) ; ligne créée par trigger à l'inscription |
| `friendships` | `id`, `requester_id`, `addressee_id`, `status` (`pending`/`accepted`), `responded_at` ; unique sur la paire non ordonnée | les deux concernés | demande : requester (pas si bloqué) ; accepter : addressee ; supprimer : l'un des deux |
| `blocks` | `blocker_id`, `blocked_id` (pk) | le bloqueur | le bloqueur ; bloquer supprime l'amitié |
| `posts` | `id`, `author_id`, `body` (≤1000), `category` (`tip`/`discut`/`sortie`/`moral`), `visibility` (`public`/`friends`), `community_id` null, `edited_at` | `can_view_post` | auteur ; dans une communauté : membres actifs |
| `post_media` | `id`, `post_id`, `owner_id`, `path`, `kind` (`image`/`video`), `width`, `height`, `position` (0–3) | si post visible | propriétaire du post, `path` commence par `{uid}/` |
| `post_likes` | `post_id`, `user_id` (pk) | si post visible | soi-même |
| `comments` | `id`, `post_id`, `author_id`, `body` (≤500) | si post visible | auteur (post visible, pas bloqué par l'auteur du post) ; suppression : auteur du commentaire ou du post |
| `job_offers` | `id`, `author_id`, `contract` (`interim`/`cdd`/`cdi`/`alternance`/`saisonnier`), `title` (≤80), `company` (≤60), `city` (≤50), `salary` (≤40), `url` (https uniquement), `description` (≤800), `contact` (≤120), `expires_at` (défaut +30 j) | membres connectés non bloqués | auteur |
| `offer_interests` | `offer_id`, `user_id` (pk) | auteur de l'offre + soi-même | soi-même |
| `communities` | `id`, `slug` (unique, `^[a-z0-9-]{3,40}$`), `name` (≤50), `description` (≤300), `visibility` (`public`/`private`), `owner_id`, `avatar_path` | toutes visibles (nom/description) | création : tout membre ; maj : owner/admin |
| `community_members` | `community_id`, `user_id` (pk), `role` (`owner`/`admin`/`member`), `status` (`active`/`pending`) | membres actifs de la communauté + soi-même | rejoindre (public → active, privé → pending) ; approuver/exclure : owner/admin ; quitter : soi |
| `conversations` | `id`, `is_group`, `title` (≤50, groupe), `created_by`, `last_message_at` | membres | via RPC uniquement |
| `conversation_members` | `conversation_id`, `user_id` (pk), `role` (`admin`/`member`), `last_read_at` | membres de la conversation | via RPC ; maj de `last_read_at` par soi |
| `messages` | `id`, `conversation_id`, `sender_id`, `body` (≤2000), `media_path`, `media_kind` | membres | membre (1:1 : pas si bloqué) ; suppression : expéditeur |
| `notifications` | `id`, `user_id`, `actor_id`, `type`, `entity_id`, `read_at` | destinataire | créées par triggers ; maj `read_at` par destinataire |
| `reports` | `id`, `reporter_id`, `target_type` (`post`/`comment`/`message`/`profile`/`offer`/`community`), `target_id`, `reason` (`spam`/`arnaque`/`harcelement`/`haine`/`contenu_choquant`/`autre`), `details` (≤500), `status` | personne (service_role) | insertion par soi |

RPC (security definer, vérifient `auth.uid()`) :
`get_or_create_dm(other_user uuid) returns uuid` (amis et non bloqués),
`create_group_chat(title text, member_ids uuid[]) returns uuid` (membres = amis du créateur, 2–49),
`add_group_chat_members(conversation uuid, member_ids uuid[])`, `leave_conversation(conversation uuid)`,
`respond_friend_request(request uuid, accept boolean)`, `block_user(target uuid)`, `unblock_user(target uuid)`,
`join_community(cid uuid)`, `create_community(slug, name, description, visibility) returns uuid`,
`mark_conversation_read(conversation uuid)`, `feed_page(before timestamptz, max int, only_friends boolean)` (optionnel, sinon requête directe).

Limites de débit (triggers `before insert`) : posts 5/min et 50/jour, commentaires 20/min, messages 30/min, demandes d'ami 30/h, offres 10/jour, signalements 20/jour, communautés 3/jour. Message d'erreur : `rate_limited`.

Storage (buckets privés sauf avatars) :
- `avatars` — public, 2 Mo, `image/jpeg|png|webp`.
- `post-media` — privé, 50 Mo, `image/jpeg|png|webp|gif`, `video/mp4|webm|quicktime`. Lecture : membre connecté si un `post_media.path = name` d'un post visible.
- `message-media` — privé, 10 Mo, images. Lecture : membres de la conversation du message qui référence le fichier.
Chemin obligatoire : `{auth.uid()}/{uuid}.{ext}` ; écriture/suppression uniquement dans son propre dossier.

Realtime : tables `messages`, `notifications`, `conversation_members` dans la publication `supabase_realtime`.

Types TypeScript : `src/lib/database.types.ts` au format `supabase gen types` (écrit à la main pour coller aux migrations ; régénérable plus tard avec la CLI).

### 3 bis. Modération et conformité (DSA, RGPD) — ajout

- `moderators` (`user_id` pk) : liste des modérateurs, gérée uniquement en SQL/service_role ; fonction `is_moderator()` (security definer).
- `reports` enrichi : `content_snapshot jsonb` rempli par un trigger security definer au moment du signalement (copie du contenu visé : le modérateur n'a jamais besoin d'accéder aux conversations privées), `status` (`open`/`actioned`/`dismissed`), `resolved_by`, `resolved_at`, `resolution_note`. Le signaleur peut lire ses propres signalements et leur décision.
- `moderation_actions` : `moderator_id`, `target_type`, `target_id`, `target_user_id`, `action` (`content_removed`/`account_suspended`/`warning`/`report_dismissed`), `reason_category`, `statement` (exposé des motifs, art. 17 DSA) ; lisible par l'utilisateur concerné ; crée une notification de type `moderation`.
- `profiles.suspended_until` : un compte suspendu ne peut plus rien publier (vérifié dans les politiques d'insertion via `is_active_user()`), mais peut se connecter, lire les décisions le concernant, exporter et supprimer ses données.
- `public_notices` : signalements de contenus illicites par des non-membres (art. 16 DSA) ; insertion uniquement côté serveur (service_role) avec limite globale de débit.
- `profiles.age_attested_at` : horodatage de l'attestation d'âge à l'onboarding (âge minimal défini par docs/CONFORMITE.md).
- RPC `export_my_data() returns jsonb` (toutes les données de l'utilisateur, portabilité RGPD).
- Les actions de modération (retrait, suspension) passent par des Server Actions qui vérifient `is_moderator()` puis utilisent le client service_role.

## 4. Routes (App Router)

Groupe `(public)` : `/` (landing), `/connexion`, `/mentions-legales`, `/cgu`, `/confidentialite`, `/cookies`, `/regles` (règles de la communauté), `/signaler` (signalement d'un contenu illicite, ouvert à tous).
Modération (connecté) : `/admin` (file des signalements, réservé aux modérateurs, 404 sinon), `/moderation` (décisions me concernant).
Routes techniques : `/auth/callback` (échange du code OAuth/PKCE ; le paramètre `next` doit être un chemin relatif commençant par `/` et pas `//`), `/auth/deconnexion` (POST).
API de l'appli iPhone (jeton Bearer, hors proxy, contrat `docs/API_V1.md`) : `POST /api/v1/media/verify`, `POST /api/v1/account/delete`, `POST /api/v1/activity`.
Groupe `(app)` (connecté + onboarding fait, sinon redirection) avec la coquille `AppShell` :
`/bienvenue` (onboarding, hors coquille), `/fil`, `/post/[id]`, `/taff`, `/taff/nouveau`, `/u/[username]`, `/amis`,
`/messages`, `/messages/[id]`, `/groupes`, `/groupes/nouveau`, `/groupes/[slug]`, `/notifications`, `/parametres`.

## 5. Arborescence et propriétaires

```
supabase/migrations/*.sql, supabase/tests/*.sql, supabase/config.toml, scripts/test-db.sh   → agent BACKEND
src/lib/supabase/{server,client,proxy,admin}.ts, src/proxy.ts, src/lib/database.types.ts,
src/lib/media/upload.ts (validation + upload navigateur), src/lib/media/signed.ts (URL signées serveur),
src/lib/auth.ts (getUser/requireUser/requireProfile côté serveur), next.config.ts (en-têtes de sécurité), .env.example → agent BACKEND
src/app/globals.css, src/app/layout.tsx, src/components/ui/*, src/components/shell/*, src/lib/cn.ts,
src/app/(public)/page.tsx (landing), docs/DESIGN.md                                            → agent DESIGN
src/app/(public)/connexion, src/app/auth/*, src/app/(app)/bienvenue, /u, /amis, /notifications, /parametres,
src/components/{auth,profile,friends,notifications,settings}/*, src/lib/actions/{auth,profile,friends,notifications,settings}.ts → agent COMPTES
src/app/(app)/fil, /post, /taff, src/components/{feed,post,taff,report}/*, src/lib/actions/{posts,comments,offers,reports}.ts → agent FIL
src/app/(app)/messages, /groupes, src/components/{messages,communities}/*, src/lib/actions/{messages,communities}.ts → agent MESSAGES
src/app/(app)/admin/*, src/app/(public)/signaler (formulaire DSA ouvert aux non-membres), src/components/admin/*,
src/lib/actions/{admin,notices}.ts, src/app/(app)/moderation (décisions me concernant)                      → agent MODÉRATION
src/app/(public)/{mentions-legales,cgu,confidentialite,cookies,regles}/*, src/config/site.ts (identité de l'éditeur, contacts),
docs/CONFORMITE.md, docs/legal/*, scripts/check-launch.mjs (refuse un lancement avec des champs légaux vides)  → agent JURIDIQUE
scripts/local-stack/*, e2e/*, playwright.config.ts, package.json (scripts et devDependencies uniquement)      → agent INTÉGRATION
```
Le composant de signalement réutilisable (`src/components/report/ReportButton.tsx`) appartient à l'agent FIL ; les autres agents l'importent.
Ne modifiez pas les fichiers d'un autre propriétaire ; si vous avez besoin d'un changement chez lui, écrivez-le dans votre rapport final.
`src/app/(app)/layout.tsx` (garde d'authentification + AppShell) : agent DESIGN, qui appelle `requireProfile()` de `src/lib/auth.ts`.

## 6. Conventions

- Server Actions dans `src/lib/actions/*.ts` (`'use server'`), entrée validée par zod, retour `{ ok: true, data } | { ok: false, error: string }` (message en français, sans détail technique).
- Jamais de `dangerouslySetInnerHTML` sur du contenu utilisateur. Liens externes : `https://` uniquement, `rel="noopener noreferrer nofollow ugc"`.
- Jamais de clé secrète côté client ; seules `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` sont publiques. `SUPABASE_SERVICE_ROLE_KEY` uniquement dans `admin.ts`.
- Pas de `.env` commité ; `.env.example` documente les variables.
- Textes de l'interface en français ; dates relatives via `Intl.RelativeTimeFormat('fr')`.
- Vérifications avant de rendre la main : `npx tsc --noEmit` et `npx eslint <vos fichiers>` sans erreur. **Ne lancez pas `next build` ni `next dev`** (plusieurs agents partagent le dossier) ; le build final est fait par le coordinateur.
- Ne faites pas de commit git : le coordinateur commite.

## 7. Compromis assumés et à revoir à l'échelle

- Fil chronologique (pas d'algorithme) : simple, transparent ; à revoir avec un classement si le volume explose.
- URL signées par requête : coûteux au-delà de ~100 médias/page ; passer à un CDN avec jetons si besoin.
- Vidéos servies telles quelles (pas de transcodage) : limite 50 Mo ; ajouter un pipeline (Mux, Cloudflare Stream) plus tard.
- Modération manuelle via la table `reports` (lecture service_role) ; prévoir un back-office et une modération automatique (texte/images) avant un lancement public.
- Limites de débit en base (triggers) : robustes mais grossières ; ajouter une protection en périphérie (WAF / Vercel) au lancement.
