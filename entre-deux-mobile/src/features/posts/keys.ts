/**
 * Clés de requête des posts (sous-clés des racines de `queryKeys`, src/lib/query.ts).
 *
 * Toutes les listes de posts (fil, groupe, profil) vivent sous `queryKeys.feed.all` : invalider
 * le fil (`queryKeys.feed.all`) rafraîchit donc aussi les listes d'un groupe et d'un profil.
 * Propriétaire : MOBILE-FIL.
 */
import { queryKeys } from '@/lib/query'
import type { PostCategory } from '@/shared/posts/types'

/** Source d'une liste de posts (contrat `PostList`, docs/handoff/ECRANS.md §2). */
export type PostScope =
  | { kind: 'feed'; category?: PostCategory }
  | { kind: 'community'; communityId: string }
  | { kind: 'author'; authorId: string }

/** Objet simple et stable (sans clé `undefined`) pour la clé de requête. */
export function scopeFilters(scope: PostScope): Record<string, string> {
  switch (scope.kind) {
    case 'feed':
      return scope.category ? { kind: 'feed', category: scope.category } : { kind: 'feed' }
    case 'community':
      return { kind: 'community', communityId: scope.communityId }
    case 'author':
      return { kind: 'author', authorId: scope.authorId }
  }
}

export const postKeys = {
  /** Toutes les listes (fil, groupes, profils). */
  lists: () => queryKeys.feed.all,
  list: (scope: PostScope) => queryKeys.feed.list(scopeFilters(scope)),
  detail: (postId: string) => queryKeys.posts.detail(postId),
  comments: (postId: string) => queryKeys.posts.comments(postId),
  /** Qui vient à une sortie (migration 9). */
  participants: (postId: string) => [...queryKeys.posts.all, 'participants', postId] as const,
} as const
