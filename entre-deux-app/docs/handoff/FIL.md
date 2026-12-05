# Passation FIL (posts, commentaires, offres, signalements)

État : terminé ; `npx tsc --noEmit` et `npx eslint` propres sur ses fichiers. **Non testé dans un navigateur** (phase 3).

## API à réutiliser
- `src/lib/actions/result.ts` : `ActionResult<T = void>` = `{ ok: true; data: T } | { ok: false; error: string; fieldErrors? }`, aides `ok(data?)`, `fail(error, fieldErrors?)`.
- `src/lib/errors.ts` : `humanizeError(error)` (codes RPC de BACKEND.md, SQLSTATE, PostgREST, Auth, Storage, réseau ; jamais de détail technique), `isNetworkError`, `errorCode`, messages `SESSION_EXPIRED_MESSAGE`, `GENERIC_ERROR_MESSAGE`, `NETWORK_ERROR_MESSAGE`.
- `src/lib/posts/types.ts` : `PostAuthor`, `PostMediaView`, `PostView` (+ `community?: { id, slug, name } | null`), `PostCursor`, `PostSource`, `PostPage`, `CommentView`, `CommentCursor`, `CommentPage`.
- `src/lib/posts/queries.ts` (server-only) : `getPosts(opts)`, `getPost(id)`, `getComments(postId, opts)`, `isUuid`, `toAuthor`. Avec `authorId` seul, les posts de groupes sont exclus.
- Composants : `PostCard({ post, viewerId, showCommunity?, onRemoved?, onAuthorBlocked?, detail? })`, `PostList({ initial, nextCursor, viewerId, source, showCommunity?, empty?, label? })`, `PostComposer({ communityId?, autoFocus?, onPosted? })`, `ReportDialog` / `ReportButton({ targetType, targetId, targetLabel?, variant?, defaultReason?, children?, className? })`, `REPORT_REASONS`.
- Génériques réutilisables (dans les dossiers FIL) : `RichText` (`components/post/rich-text.tsx` : liens https seulement, `rel` ugc/nofollow, aucun HTML), `copyText` / `ShareFallbackDialog` (`components/post/share.tsx`), `RouteError` et squelettes (`components/feed/route-states.tsx`, `feed-skeleton.tsx`).

## Server Actions
`posts.ts` : `createPost` (vérifie `{uid}/…`, 4 photos ou 1 vidéo, `verifyUploadedMediaList` avant insertion, type réel détecté), `deletePost`, `setPostLike`, `loadMorePosts`, `blockAuthor` (RPC `block_user`). `comments.ts` : `addComment`, `deleteComment`, `loadMoreComments`. `offers.ts` : `createOffer(prev, formData)` (useActionState, redirige `/taff?publiee=1`), `deleteOffer`, `setOfferInterest`, `loadMoreOffers`. `reports.ts` : `reportContent` (4 champs seulement).

## Routes
`/fil` (onglets `?onglet=amis`, `?categorie=`, `?compose=1`), `/post/[id]`, `/taff`, `/taff/[id]`, `/taff/nouveau` ; `loading` / `error` / `not-found` fournis.

## Juridique D2
Textes dans `src/lib/offers/rules.ts`. Employeur, ville, description obligatoires ; intérim → « entreprise de travail temporaire » ; dates de publication et d'expiration affichées ; case de certification ; encarts règles et anti-arnaque ; avertissements non bloquants à la saisie (pas de blocage automatique, art. 14 DSA).

## Pour les autres agents
- **COMPTES** : `/u/[username]` → `PostList source={{ authorId }}` ; `/parametres` doit permettre le **déblocage** (la confirmation de blocage l'annonce) ; `blockAuthor` peut doublonner votre action de blocage : gardez-en une.
- **MESSAGES** : `/groupes/[slug]` → `PostComposer communityId` + `PostList source={{ communityId }}` (`createPost` appelle `refresh()`) ; signalement : `ReportButton targetType="message" | "community"`.
- **BACKEND** : `feed_page` sans paramètre de catégorie : « Amis + catégorie » parcourt au plus 4 pages de 50 posts puis filtre (résultats possiblement incomplets) → ajouter `category`.
- **MODÉRATION** : quand les nouveaux motifs `report_reason` apparaîtront, tsc signalera les libellés manquants dans `REPORT_REASONS` (textes dans CONFORMITE.md D3).

## Limites connues
Pas de pourcentage de progression d'envoi (supabase-js ne le fournit pas : état par fichier + « x sur n ») ; un admin de groupe ne peut pas supprimer un post depuis `PostCard` (la RLS l'autorise, l'interface ne connaît pas le rôle).
