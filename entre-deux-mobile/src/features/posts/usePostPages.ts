/**
 * Pages de posts d'une source (fil, groupe, profil), paginées par curseur (created_at, id).
 * Plusieurs composants peuvent lire la même source : TanStack Query ne fait qu'une requête.
 * Propriétaire : MOBILE-FIL.
 */
import { useInfiniteQuery } from '@tanstack/react-query'
import { useAuth } from '@/lib/auth'
import type { PostCursor } from '@/shared/posts/types'
import { fetchPostPage } from './api'
import { postKeys, type PostScope } from './keys'

export function usePostPages(scope: PostScope) {
  const { user } = useAuth()
  const viewerId = user?.id ?? null
  return useInfiniteQuery({
    queryKey: postKeys.list(scope),
    queryFn: ({ pageParam }) => fetchPostPage(scope, pageParam, viewerId ?? ''),
    initialPageParam: null as PostCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: viewerId !== null,
  })
}
