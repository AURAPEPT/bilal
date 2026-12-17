// Propriétaire : MOBILE-SOCIAL
/**
 * Compteurs des pastilles (contrat lu par BadgesProvider, src/lib/badges.tsx) :
 * - `messages` : conversations non lues (dernier message plus récent que ma lecture) ;
 * - `notifications` : notifications non lues.
 *
 * Temps réel comme le site : INSERT sur `messages` (RLS : mes conversations) et sur
 * `notifications` (filtrée sur moi) → relecture des compteurs, regroupée sur 800 ms.
 * Retour au premier plan : relecture (focus TanStack Query + `onResync`). Canal coupé :
 * sondage toutes les 60 s en attendant qu'il revienne.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { queryKeys } from '@/lib/query'
import { countUnreadConversations, countUnreadNotifications } from '@/features/messages/api'
import { isConversationAddedNotification, useRealtimeChanges, type ChangeBinding } from '@/features/messages/realtime'

export type BadgeCounts = { notifications: number; messages: number }

/** Repli sans temps réel. */
export const BADGE_POLL_MS = 60_000
/** Regroupement des relectures (rafale de messages). */
const REFRESH_DEBOUNCE_MS = 800

export function useBadgeCounts(userId: string | null): BadgeCounts {
  const queryClient = useQueryClient()
  const enabled = userId !== null
  const uid = userId ?? ''

  const bindings = useMemo<ChangeBinding[]>(
    () => [
      { event: 'INSERT', table: 'messages' },
      { event: 'INSERT', table: 'notifications', filter: `user_id=eq.${uid}` },
    ],
    [uid],
  )

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<{ messages: boolean; notifications: boolean }>({ messages: false, notifications: false })

  const refresh = useCallback(
    (which: { messages?: boolean; notifications?: boolean }) => {
      if (!enabled) return
      pending.current = {
        messages: pending.current.messages || Boolean(which.messages),
        notifications: pending.current.notifications || Boolean(which.notifications),
      }
      if (timer.current) return
      timer.current = setTimeout(() => {
        timer.current = null
        const todo = pending.current
        pending.current = { messages: false, notifications: false }
        if (todo.messages) void queryClient.invalidateQueries({ queryKey: queryKeys.badges.messages(uid) })
        if (todo.notifications) void queryClient.invalidateQueries({ queryKey: queryKeys.badges.notifications(uid) })
      }, REFRESH_DEBOUNCE_MS)
    },
    [enabled, queryClient, uid],
  )

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const live = useRealtimeChanges({
    channelName: `badges:${uid}`,
    bindings,
    enabled,
    onResync: () => refresh({ messages: true, notifications: true }),
    onChange: (binding, payload) => {
      if (binding.table === 'notifications') {
        // Ajout à un groupe de discussion : il peut déjà contenir des messages non lus.
        refresh({ notifications: true, messages: isConversationAddedNotification(payload.new, uid) })
        return
      }
      // Ses propres messages ne comptent pas (la base met à jour sa lecture à l'envoi).
      const row = payload.new as Record<string, unknown> | undefined
      if (row && row.sender_id === uid) return
      refresh({ messages: true })
    },
  })

  const pollInterval = live === 'offline' ? BADGE_POLL_MS : false

  const messages = useQuery({
    queryKey: queryKeys.badges.messages(uid),
    queryFn: () => countUnreadConversations(uid),
    enabled,
    staleTime: 15_000,
    refetchInterval: pollInterval,
  })
  const notifications = useQuery({
    queryKey: queryKeys.badges.notifications(uid),
    queryFn: () => countUnreadNotifications(uid),
    enabled,
    staleTime: 15_000,
    refetchInterval: pollInterval,
  })

  return useMemo(
    () => ({ messages: enabled ? (messages.data ?? 0) : 0, notifications: enabled ? (notifications.data ?? 0) : 0 }),
    [enabled, messages.data, notifications.data],
  )
}
