// Propriétaire : MOBILE-SOCIAL
/**
 * Abonnements temps réel (postgres_changes) de la messagerie et des pastilles, portés du site
 * (src/lib/messages/realtime.ts).
 *
 * - Seules `messages` et `notifications` sont publiées (comme le site) : l'ajout à un groupe de
 *   discussion arrive par la notification `conversation_added`.
 * - Le jeton de la session est posé sur la socket avant l'abonnement (`realtime.setAuth`) : la
 *   RLS s'applique à chaque événement. Les appelants revérifient quand même chaque ligne.
 * - Coupure (erreur, délai, fermeture) : statut « offline », nouvel essai avec un délai
 *   croissant (3 s, 10 s, 30 s, 60 s). L'appelant prévoit un repli (sondage).
 * - `onResync` : canal de nouveau actif après une coupure, et retour au premier plan
 *   (AppState) — l'appelant recharge ce qu'il a pu manquer.
 */
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { supabase } from '@/lib/supabase'

export type LiveStatus = 'connecting' | 'live' | 'offline'

export type ChangeBinding = {
  event: 'INSERT' | 'DELETE'
  table: 'messages' | 'notifications'
  /** Filtre côté serveur, ex. `conversation_id=eq.<uuid>` (sans effet sur DELETE). */
  filter?: string
}

export type ChangePayload = RealtimePostgresChangesPayload<Record<string, unknown>>

export const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 60_000]

export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(Math.max(attempt, 0), RETRY_DELAYS_MS.length - 1)]
}

export function useRealtimeChanges({
  channelName,
  bindings,
  onChange,
  onResync,
  enabled = true,
}: {
  /** Nom du canal (ex. `conversation:<id>`), suffixé d'un hasard à chaque abonnement. */
  channelName: string
  bindings: ChangeBinding[]
  onChange: (binding: ChangeBinding, payload: ChangePayload) => void
  onResync?: () => void
  enabled?: boolean
}): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>('connecting')
  const [attempt, setAttempt] = useState(0)
  const onChangeRef = useRef(onChange)
  const onResyncRef = useRef(onResync)
  const statusRef = useRef<LiveStatus>('connecting')
  const bindingsKey = JSON.stringify(bindings)

  useEffect(() => {
    onChangeRef.current = onChange
    onResyncRef.current = onResync
  })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let channel: RealtimeChannel | null = null
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let hadSubscription = false
    let hadFailure = attempt > 0
    const parsedBindings = JSON.parse(bindingsKey) as ChangeBinding[]

    const update = (next: LiveStatus) => {
      statusRef.current = next
      setStatus(next)
    }

    const scheduleRetry = () => {
      if (cancelled || retryTimer) return
      retryTimer = setTimeout(() => {
        retryTimer = null
        if (!cancelled) setAttempt((n) => n + 1)
      }, retryDelay(attempt))
    }

    const start = async () => {
      try {
        await supabase.realtime.setAuth()
      } catch {
        // Sans jeton frais, l'abonnement échouera et on passera en repli.
      }
      if (cancelled) return
      // Sujet unique : `channel()` renverrait sinon l'ancien canal du même nom en cours de fermeture.
      channel = supabase.channel(`${channelName}:${Math.random().toString(36).slice(2, 10)}`)
      for (const binding of parsedBindings) {
        channel.on(
          'postgres_changes',
          { event: binding.event, schema: 'public', table: binding.table, ...(binding.filter ? { filter: binding.filter } : {}) },
          (payload: ChangePayload) => {
            if (!cancelled) onChangeRef.current(binding, payload)
          },
        )
      }
      try {
        channel.subscribe((state) => {
          if (cancelled) return
          if (state === 'SUBSCRIBED') {
            update('live')
            if (hadSubscription || hadFailure) onResyncRef.current?.()
            hadSubscription = true
            hadFailure = false
          } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') {
            hadFailure = true
            update('offline')
            scheduleRetry()
          }
        })
      } catch {
        hadFailure = true
        update('offline')
        scheduleRetry()
      }
    }

    void start()

    // Retour au premier plan : rattrapage, et nouvel essai immédiat si le canal est coupé.
    let appState = AppState.currentState
    const subscription = AppState.addEventListener('change', (next) => {
      const wasBackground = appState !== 'active'
      appState = next
      if (cancelled || next !== 'active' || !wasBackground) return
      onResyncRef.current?.()
      if (statusRef.current === 'offline' && !retryTimer) setAttempt((n) => n + 1)
    })

    return () => {
      cancelled = true
      subscription.remove()
      if (retryTimer) clearTimeout(retryTimer)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [channelName, bindingsKey, enabled, attempt])

  return enabled ? status : 'offline'
}

/** Vrai si la ligne `notifications` reçue annonce l'ajout du membre à un groupe de discussion. */
export function isConversationAddedNotification(value: unknown, userId: string): boolean {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return row.type === 'conversation_added' && row.user_id === userId
}

/** Ligne `messages` telle qu'envoyée par Realtime (aucune jointure). */
export type RealtimeMessageRow = {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  media_path: string | null
  media_kind: string | null
  created_at: string
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

/** Valide une ligne `messages` reçue en temps réel (forme attendue, sinon null). */
export function parseRealtimeMessage(value: unknown): RealtimeMessageRow | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (
    !isUuid(row.id) ||
    !isUuid(row.conversation_id) ||
    !isUuid(row.sender_id) ||
    typeof row.created_at !== 'string'
  ) {
    return null
  }
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    sender_id: row.sender_id,
    body: typeof row.body === 'string' ? row.body : '',
    media_path: typeof row.media_path === 'string' ? row.media_path : null,
    media_kind: typeof row.media_kind === 'string' ? row.media_kind : null,
    created_at: row.created_at,
  }
}
