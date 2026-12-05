'use client'

import { useCallback, useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useShellBadges } from '@/components/shell'
import { getUnreadConversationsCount } from '@/lib/actions/messages'
import { isConversationAddedNotification, parseRealtimeMessage, useRealtimeChanges, type ChangeBinding } from '@/lib/messages/realtime'

const RECOUNT_DELAY_MS = 1_500

/**
 * Pastille « Messages » en temps réel : à chaque nouveau message d'une autre personne
 * dans une de MES conversations (RLS Realtime), ou quand on m'ajoute à un groupe, on
 * relit le nombre exact de conversations non lues (Server Action, regroupée sur 1,5 s)
 * et on le pose dans la coquille. Rien n'est compté pour la conversation ouverte à
 * l'écran (elle est marquée lue par sa page).
 *
 * À monter UNE fois dans la coquille connectée (layout (app), sous AppShell), comme
 * RealtimeNotificationsBadge : `<RealtimeMessagesBadge userId={user.id} />`. Ne rend rien.
 * Sans temps réel : la pastille se recale à la prochaine navigation (layout) et au retour
 * au premier plan.
 */
export function RealtimeMessagesBadge({ userId }: { userId: string }) {
  const { setUnreadMessages } = useShellBadges()
  const pathname = usePathname()
  const pathnameRef = useRef(pathname)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    },
    [],
  )

  const recount = useCallback(() => {
    if (timerRef.current) return
    timerRef.current = setTimeout(async () => {
      timerRef.current = null
      try {
        const result = await getUnreadConversationsCount()
        if (result.ok) setUnreadMessages(result.data.unread)
      } catch {
        // Hors ligne : on se recalera au prochain événement.
      }
    }, RECOUNT_DELAY_MS)
  }, [setUnreadMessages])

  const bindings: ChangeBinding[] = [
    { event: 'INSERT', table: 'messages' },
    { event: 'INSERT', table: 'notifications', filter: `user_id=eq.${userId}` },
  ]

  useRealtimeChanges({
    channelName: `unread:${userId}`,
    bindings,
    onResync: recount,
    onChange: (binding, payload) => {
      if (binding.table === 'messages') {
        const row = parseRealtimeMessage(payload.new)
        if (!row || row.sender_id === userId) return
        const open = pathnameRef.current === `/messages/${row.conversation_id}`
        if (open && document.visibilityState === 'visible') return
      } else if (!isConversationAddedNotification(payload.new, userId)) {
        return
      }
      recount()
    },
  })

  return null
}
