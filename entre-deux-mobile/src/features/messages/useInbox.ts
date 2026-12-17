// Propriétaire : MOBILE-SOCIAL
/**
 * Liste des conversations (TanStack Query, pages de 40) et son temps réel, comme
 * conversation-list.tsx du site :
 * - nouveau message dans une conversation connue → aperçu, non lu et ordre mis à jour dans le
 *   cache (`applyIncomingMessage`) ;
 * - conversation inconnue (premier message privé) ou ajout à un groupe (`conversation_added`)
 *   → relecture du serveur, regroupée sur 1,2 s ;
 * - reconnexion et retour au premier plan → relecture.
 */
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useAuth } from '@/lib/auth'
import { fetchConversationPage } from './api'
import { applyIncomingMessage, type ConversationPage, type InboxData } from './inbox'
import { messageKeys } from './keys'
import { isConversationAddedNotification, parseRealtimeMessage, useRealtimeChanges, type ChangeBinding, type LiveStatus } from './realtime'

const REFRESH_DELAY_MS = 1_200

export function useInbox() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const queryClient = useQueryClient()

  const query = useInfiniteQuery({
    queryKey: messageKeys.inbox(),
    queryFn: ({ pageParam }) => fetchConversationPage(userId, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last: ConversationPage) => (last.hasMore ? last.nextOffset : undefined),
    enabled: Boolean(userId),
  })

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scheduleRefresh = useCallback(() => {
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      void queryClient.invalidateQueries({ queryKey: messageKeys.inbox() })
    }, REFRESH_DELAY_MS)
  }, [queryClient])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const bindings = useMemo<ChangeBinding[]>(
    () => [
      { event: 'INSERT', table: 'messages' },
      { event: 'INSERT', table: 'notifications', filter: `user_id=eq.${userId}` },
    ],
    [userId],
  )

  const live: LiveStatus = useRealtimeChanges({
    channelName: `inbox:${userId}`,
    bindings,
    enabled: Boolean(userId),
    onResync: scheduleRefresh,
    onChange: (binding, payload) => {
      if (binding.table === 'notifications') {
        if (isConversationAddedNotification(payload.new, userId)) scheduleRefresh()
        return
      }
      const row = parseRealtimeMessage(payload.new)
      if (!row) return
      const current = queryClient.getQueryData<InfiniteData<ConversationPage, number>>(messageKeys.inbox())
      if (!current) return
      const result = applyIncomingMessage(current as InboxData, row, userId)
      if (!result.known) {
        scheduleRefresh()
        return
      }
      if (result.data !== current) queryClient.setQueryData(messageKeys.inbox(), result.data as InfiniteData<ConversationPage, number>)
    },
  })

  return { ...query, live }
}
