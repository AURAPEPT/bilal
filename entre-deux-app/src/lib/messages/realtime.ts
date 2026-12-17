import { useEffect, useRef, useState } from 'react'
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'

/*
 * Abonnements Realtime (postgres_changes) de la messagerie — NAVIGATEUR uniquement.
 *
 * - Client navigateur authentifié : le jeton de session est (re)posé sur la socket avant
 *   l'abonnement (realtime.setAuth), donc la RLS de `messages` s'applique à chaque
 *   événement (conversations dont on est membre, comptes bloqués masqués).
 * - Les appelants revérifient quand même chaque événement (conversation attendue…) :
 *   l'interface ne s'appuie pas uniquement sur le filtre serveur.
 * - Canal retiré au démontage. Après une coupure (erreur, délai, fermeture), le statut
 *   passe à « offline » : l'appelant prévoit un repli (sondage), et on retente
 *   l'abonnement avec un délai croissant, au retour du réseau ou de l'onglet.
 * - `onResync` est appelé quand le canal redevient actif après une coupure, et au retour
 *   au premier plan : l'appelant recharge ce qu'il a pu manquer.
 */

export type LiveStatus = 'connecting' | 'live' | 'offline'

export type ChangeBinding = {
  event: 'INSERT' | 'DELETE'
  /**
   * `conversation_members` n'est plus publiée (ses DELETE contourneraient la RLS) : l'ajout
   * à un groupe arrive par la notification `conversation_added` (table `notifications`).
   */
  table: 'messages' | 'notifications'
  /** Filtre côté serveur, ex. `conversation_id=eq.<uuid>` (sans effet sur DELETE). */
  filter?: string
}

export type ChangePayload = RealtimePostgresChangesPayload<Record<string, unknown>>

const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 60_000]

export function useRealtimeChanges({
  channelName,
  bindings,
  onChange,
  onResync,
  enabled = true,
}: {
  /** Nom unique du canal (ex. `conversation:<id>`). */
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
    const supabase = createClient()
    const parsedBindings = JSON.parse(bindingsKey) as ChangeBinding[]

    const update = (next: LiveStatus) => {
      statusRef.current = next
      setStatus(next)
    }

    const scheduleRetry = () => {
      if (cancelled || retryTimer) return
      const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
      retryTimer = setTimeout(() => {
        retryTimer = null
        if (!cancelled) setAttempt((n) => n + 1)
      }, delay)
    }

    const start = async () => {
      try {
        // Jeton de la session courante sur la socket Realtime (RLS avec l'identité du membre).
        await supabase.realtime.setAuth()
      } catch {
        // Sans jeton frais, l'abonnement échouera et on passera en repli.
      }
      if (cancelled) return
      // Sujet unique par abonnement : `supabase.channel()` renverrait sinon l'ancien canal
      // du même nom tant que sa fermeture (asynchrone) n'est pas terminée.
      channel = supabase.channel(`${channelName}:${Math.random().toString(36).slice(2, 10)}`)
      for (const binding of parsedBindings) {
        channel.on(
          'postgres_changes',
          {
            event: binding.event,
            schema: 'public',
            table: binding.table,
            ...(binding.filter ? { filter: binding.filter } : {}),
          },
          (payload: ChangePayload) => {
            if (!cancelled) onChangeRef.current(binding, payload)
          },
        )
      }
      try {
        subscribe(channel)
      } catch {
        hadFailure = true
        update('offline')
        scheduleRetry()
      }
    }

    const subscribe = (target: RealtimeChannel) => {
      target.subscribe((state) => {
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
    }

    void start()

    const wakeUp = () => {
      if (cancelled || document.visibilityState !== 'visible') return
      onResyncRef.current?.()
      if (statusRef.current === 'offline' && !retryTimer) setAttempt((n) => n + 1)
    }
    document.addEventListener('visibilitychange', wakeUp)
    window.addEventListener('online', wakeUp)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', wakeUp)
      window.removeEventListener('online', wakeUp)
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

/** Valide une ligne `messages` reçue en temps réel (forme attendue, sinon null). */
export function parseRealtimeMessage(value: unknown): RealtimeMessageRow | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (
    typeof row.id !== 'string' ||
    !UUID_RE.test(row.id) ||
    typeof row.conversation_id !== 'string' ||
    typeof row.sender_id !== 'string' ||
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
