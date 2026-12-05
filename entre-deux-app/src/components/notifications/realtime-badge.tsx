'use client'

import { useEffect, useRef } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { useShellBadges } from '@/components/shell'
import { createClient } from '@/lib/supabase/client'

/**
 * Appelle `onInsert` à chaque nouvelle notification de la personne connectée
 * (Realtime postgres_changes, INSERT filtré sur user_id ; la RLS s'applique aussi).
 * `userId` : identifiant connu côté serveur ; sinon lu dans la session du navigateur.
 */
export function useNotificationInserts(onInsert: () => void, userId?: string) {
  const onInsertRef = useRef(onInsert)
  useEffect(() => {
    onInsertRef.current = onInsert
  }, [onInsert])

  useEffect(() => {
    let cancelled = false
    let channel: RealtimeChannel | null = null
    const supabase = createClient()

    const start = async () => {
      let id = userId
      if (!id) {
        const { data } = await supabase.auth.getSession()
        id = data.session?.user.id
      }
      if (!id || cancelled) return
      try {
        // Jeton de la session sur la socket Realtime : la RLS s'applique avec l'identité du membre.
        await supabase.realtime.setAuth()
      } catch {
        // Sans jeton, l'abonnement échoue : la pastille se mettra à jour à la prochaine navigation.
      }
      if (cancelled) return
      channel = supabase
        .channel(`notifications-${id}-${Math.random().toString(36).slice(2, 8)}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${id}` }, () => {
          if (!cancelled) onInsertRef.current()
        })
        .subscribe()
    }
    void start()

    return () => {
      cancelled = true
      if (channel) void supabase.removeChannel(channel)
    }
  }, [userId])
}

/**
 * Pastille des notifications en temps réel : incrémente le compteur de la coquille à chaque
 * nouvelle notification. À monter UNE fois dans la coquille connectée (agent DESIGN /
 * layout (app)), par ex. `<RealtimeNotificationsBadge userId={user.id} />` dans AppShell.
 * Ne rend rien.
 */
export function RealtimeNotificationsBadge({ userId }: { userId?: string }) {
  const { setUnreadNotifications } = useShellBadges()
  useNotificationInserts(() => setUnreadNotifications((count) => count + 1), userId)
  return null
}
