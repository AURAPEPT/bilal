// Propriétaire : MOBILE-SOCIAL
/** Requêtes des groupes (TanStack Query) et invalidation après une action. */
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { fetchCommunity, fetchDiscoverCommunities, fetchMyCommunities, groupKeys, type Community } from './api'

export function useMyCommunities() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  return useQuery({
    queryKey: groupKeys.mine(),
    queryFn: () => fetchMyCommunities(userId),
    enabled: Boolean(userId),
    staleTime: 30_000,
  })
}

export function useDiscoverCommunities(query: string) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  return useQuery({
    queryKey: groupKeys.discover(query),
    queryFn: () => fetchDiscoverCommunities(userId, query),
    enabled: Boolean(userId),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  })
}

export function useCommunity(slug: string) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  return useQuery({
    queryKey: groupKeys.detail(slug),
    queryFn: () => fetchCommunity(slug, userId),
    enabled: Boolean(userId && slug),
    staleTime: 15_000,
  })
}

/** Après une action sur un groupe : listes, page du groupe, et fils (posts visibles). */
export function invalidateCommunities(client: QueryClient, options: { feed?: boolean } = {}) {
  void client.invalidateQueries({ queryKey: groupKeys.all })
  if (options.feed) void client.invalidateQueries({ queryKey: queryKeys.feed.all })
}

export function useInvalidateCommunities() {
  const client = useQueryClient()
  return useCallback((options?: { feed?: boolean }) => invalidateCommunities(client, options), [client])
}

/** Met à jour le groupe en cache (page du groupe) sans attendre la relecture. */
export function usePatchCommunity(slug: string) {
  const client = useQueryClient()
  return useCallback(
    (patch: Partial<Community>) => client.setQueryData<Community | null>(groupKeys.detail(slug), (current) => (current ? { ...current, ...patch } : current)),
    [client, slug],
  )
}
