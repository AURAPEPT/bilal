# Contrats d'interface entre agents de la phase 2

Ces fichiers sont importés par plusieurs agents qui travaillent en même temps. **Le propriétaire les écrit EN PREMIER** (même en version simple), avec exactement ces noms et signatures, puis les enrichit. Les autres agents codent contre ces signatures ; si le fichier n'existe pas encore quand ils compilent, ils attendent quelques minutes et réessaient (ne jamais l'écrire à la place du propriétaire).

## Agent FIL — posts et signalement

`src/lib/posts/types.ts`
```ts
export type PostAuthor = { id: string; username: string; display_name: string; avatar_url: string | null } | null // null = compte supprimé/bloqué
export type PostMediaView = { id: string; kind: 'image' | 'video'; url: string; width: number | null; height: number | null }
export type PostView = {
  id: string; body: string; category: Enums<'post_category'>; visibility: Enums<'post_visibility'>;
  community_id: string | null; created_at: string; edited_at: string | null;
  author: PostAuthor; media: PostMediaView[]; like_count: number; comment_count: number;
  liked_by_me: boolean; is_mine: boolean
}
```
(utiliser les noms d'enums réels de `src/lib/database.types.ts`)

`src/lib/posts/queries.ts` (`import 'server-only'`)
```ts
export async function getPosts(opts: {
  authorId?: string; communityId?: string; onlyFriends?: boolean; category?: Enums<'post_category'>;
  before?: string; beforeId?: string; limit?: number // défaut 20, max 50
}): Promise<{ posts: PostView[]; nextCursor: { before: string; beforeId: string } | null }>
export async function getPost(id: string): Promise<PostView | null>
```
Signe les médias par lot (`signPaths`) ; respecte la RLS (session de l'utilisateur).

`src/components/post/post-card.tsx` (`'use client'`) : `export function PostCard(props: { post: PostView; viewerId: string; showCommunity?: boolean })`.
`src/components/post/post-list.tsx` (`'use client'`) : `export function PostList(props: { initial: PostView[]; nextCursor: …; viewerId: string; source: { authorId?: string; communityId?: string; onlyFriends?: boolean; category?: … } })` — charge la suite via une Server Action `loadMorePosts` de `src/lib/actions/posts.ts`.
`src/components/post/post-composer.tsx` (`'use client'`) : `export function PostComposer(props: { communityId?: string; autoFocus?: boolean; onPosted?: () => void })`.

`src/components/report/report-dialog.tsx` (`'use client'`) :
```ts
export type ReportTargetType = Enums<'report_target'> // post | comment | message | profile | offer | community
export function ReportDialog(props: { open: boolean; onOpenChange: (open: boolean) => void; targetType: ReportTargetType; targetId: string; targetLabel?: string })
export function ReportButton(props: { targetType: ReportTargetType; targetId: string; targetLabel?: string; variant?: 'icon' | 'text' })
```
Server Action associée : `reportContent({ targetType, targetId, reason, details })` dans `src/lib/actions/reports.ts`.

## Agent COMPTES — profils et amis

`src/lib/profiles/queries.ts` (`import 'server-only'`) : `getProfileByUsername(username): Promise<ProfileView | null>`, `getFriendshipState(otherId): Promise<'self' | 'none' | 'pending_sent' | 'pending_received' | 'friends' | 'blocked'>`, `listFriends(userId?, opts?): Promise<ProfileSummary[]>` (amis acceptés de l'utilisateur courant par défaut).
`src/lib/profiles/types.ts` : `ProfileSummary = { id; username; display_name; avatar_url: string | null; job_search: string | null; city: string | null }`.
`src/components/friends/friend-picker.tsx` (`'use client'`) : `export function FriendPicker(props: { friends: ProfileSummary[]; selected: string[]; onChange: (ids: string[]) => void; max?: number; excludeIds?: string[] })` — utilisé par MESSAGES pour créer un groupe de discussion.

## Agent MESSAGES — conversations

`src/lib/actions/messages.ts` exporte `startDirectMessage(otherUserId: string): Promise<ActionResult<{ conversationId: string }>>` (appelle `get_or_create_dm`) — utilisé par COMPTES sur la page profil (bouton « Message »), puis `router.push('/messages/' + id)`.

## Commun
- `ActionResult<T>` : `{ ok: true; data: T } | { ok: false; error: string }` — défini dans `src/lib/actions/result.ts` (propriétaire : agent FIL, qui l'écrit en tout premier ; les autres l'importent).
- Codes d'erreur RPC → messages français : `src/lib/errors.ts` exporte `humanizeError(error: unknown): string` (propriétaire : agent FIL, écrit en tout premier). Tout le monde l'utilise pour afficher les erreurs Supabase (`rate_limited` → « Doucement ! Réessaie dans une minute. », `not_friends` → …, etc.).
- `src/config/policy.ts` (coordinateur) : `MIN_SIGNUP_AGE`, `LIMITS` — importer ces constantes pour les `maxLength` et la validation zod (identiques aux CHECK de la base).

## Vérification du contenu des fichiers (coordinateur) — OBLIGATOIRE
Supabase Storage se fie au type MIME déclaré par le navigateur (un HTML déclaré `image/png` est accepté). **Toute Server Action qui référence un fichier envoyé** (post_media, messages.media_path, profiles.avatar_path) doit d'abord appeler, côté serveur :
```ts
import { verifyUploadedMedia, verifyUploadedMediaList, isOwnMediaPath } from '@/lib/media/verify'
const check = await verifyUploadedMediaList('post-media', paths, user.id, ['image', 'video'])
if (!check.ok) return { ok: false, error: check.error } // les fichiers invalides ont déjà été supprimés
// check.media[i] = { kind: 'image' | 'video', mime } → utiliser ce kind (pas celui envoyé par le client)
```
Buckets : `'avatars'` (image), `'post-media'` (image/vidéo), `'message-media'` (image). Testé contre la pile locale (`e2e/server/media-verify.mts`).
Depuis la migration `20261206000800_mobile_api.sql`, cette vérification **inscrit** aussi le fichier au registre des médias vérifiés : sans elle, la base refuse le rattachement (`invalid_media`). Un fichier vérifié ne peut plus être remplacé : pour changer une photo, envoyer un nouveau fichier. L'appli iPhone passe par `POST /api/v1/media/verify` (`docs/API_V1.md`). Échecs possibles : `check.code` = `invalid_media` (fichiers supprimés), `rate_limited` (120 par heure, fichiers gardés), `server_error`, `unavailable`.

## Décisions juridiques (coordinateur) — OBLIGATOIRE
Lire `docs/CONFORMITE.md` §0 (D1 à D5) et la ligne de son agent au §3 avant d'écrire un formulaire. Résumé :
- **D1** : inscription réservée aux 15 ans et plus (`MIN_SIGNUP_AGE` de `@/config/policy`, dérivé de `site.minimumAge`) ; deux cases distinctes non pré-cochées (âge / CGU) ; jamais de date de naissance.
- **D2** : offre d'emploi avec employeur, ville et description obligatoires, date de publication affichée, case de certification, encarts règles et anti-arnaque, mention « entreprise de travail temporaire » pour l'intérim.
- **D3** : `/signaler` (art. 16 DSA) et exposé des motifs (art. 17 DSA) selon le modèle ; signalement in-app avec mention de bonne foi.
- **D4** : aucun traceur soumis à consentement (pas de bandeau) : ni mesure d'audience, ni script, ni `localStorage` à des fins non nécessaires.
- Identité de l'éditeur : `src/config/site.ts` ; ne jamais inventer une valeur `À_COMPLÉTER`. `npm run check:launch` refuse le lancement tant qu'il en reste.

## E-mails transactionnels (propriétaire : BACKEND ; utilisé par MODÉRATION)
`src/lib/email/send.ts` (`import 'server-only'`), signature figée :
```ts
export type EmailMessage = { to: string; subject: string; text: string; replyTo?: string }
export function isEmailConfigured(): boolean
export async function sendEmail(message: EmailMessage): Promise<{ ok: true } | { ok: false; error: string }> // ne lève jamais
```
Texte brut uniquement. Si l'envoi échoue, l'action appelante ne doit pas échouer : elle laisse `acknowledged_at` / `decision_notified_at` à null pour qu'un modérateur voie que l'e-mail n'est pas parti.

## Modération (BACKEND partie A, prête)
Enums : `moderation_ground_type` (`illegal` | `terms`), `notice_reason` (11 valeurs, dont `abus_sexuel_mineur` qui seul dispense de nom et d'e-mail), `report_reason` (+ `moins_de_15_ans`, `terrorisme`, `abus_sexuel_mineur`, `vie_privee`, `usurpation`). Colonnes : `moderation_actions.ground_type`, `ground_reference`, `automated`, `legal_hold` (lu via RPC `moderation_action_holds(action_ids uuid[])`) ; `reports.authorities_notified_at`, `authorities_note`, `legal_hold` ; `public_notices.decision_note` (obligatoire si status ≠ open), `acknowledged_at`, `decision_notified_at`, `authorities_notified_at`, `authorities_note`, `legal_hold`. Bucket de preuves (BACKEND, partie B) : `moderation-evidence` (privé, service_role seulement).
