// Propriétaire : MOBILE-SOCIAL
/**
 * Ouvrir (ou créer) la conversation privée avec un membre — contrat partagé
 * (docs/handoff/ECRANS.md §2), utilisé par FIL (profil, post) et TAFF (bon plan).
 *
 *   const startConversation = useStartConversation()
 *   <Button onPress={() => startConversation(profile.id)} loading={startConversation.pending} />
 *   // ou : const { start, pending } = useStartConversation()
 *
 * Appelle `rpc('get_or_create_dm')` (vérifie amitié / blocage / suspension côté base), puis
 * pousse `/messages/[id]`. En cas de refus, un toast explique pourquoi (message humain).
 */
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { APP_ERROR_MESSAGES, humanizeError } from '@/shared/errors'
import { useToast } from '@/ui'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type StartConversationResult = { ok: true; conversationId: string } | { ok: false; error: string }

/** Appel brut (sans navigation) : renvoie l'id de la conversation privée avec `otherUserId`. */
export async function getOrCreateDirectConversation(otherUserId: string, myId: string | null): Promise<StartConversationResult> {
  if (!UUID_PATTERN.test(otherUserId) || otherUserId === myId) {
    return { ok: false, error: APP_ERROR_MESSAGES.invalid_target }
  }
  try {
    const { data, error } = await supabase.rpc('get_or_create_dm', { other_user: otherUserId })
    if (error) return { ok: false, error: humanizeError(error) }
    if (typeof data !== 'string' || !UUID_PATTERN.test(data)) return { ok: false, error: APP_ERROR_MESSAGES.invalid_conversation }
    return { ok: true, conversationId: data }
  } catch (error) {
    return { ok: false, error: humanizeError(error) }
  }
}

export type StartConversation = ((otherUserId: string) => Promise<boolean>) & {
  /** Même fonction, pour la déstructuration `const { start } = useStartConversation()`. */
  start: (otherUserId: string) => Promise<boolean>
  /** Vrai pendant l'appel (bouton en chargement). */
  pending: boolean
}

/** Verrou contre le double appui (une seule ouverture de conversation à la fois dans l'appli). */
const startLock = { busy: false }

/**
 * Renvoie une fonction `start(otherUserId)` : ouvre la conversation privée et renvoie `true`,
 * ou affiche l'erreur et renvoie `false`. Ignore les appuis répétés pendant l'appel.
 */
export function useStartConversation(): StartConversation {
  const router = useRouter()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const myId = user?.id ?? null
  const [pending, setPending] = useState(false)

  const start = useCallback(
    async (otherUserId: string): Promise<boolean> => {
      if (startLock.busy) return false
      startLock.busy = true
      setPending(true)
      try {
        const result = await getOrCreateDirectConversation(otherUserId, myId)
        if (!result.ok) {
          toast.show({ message: result.error, tone: 'danger' })
          return false
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.conversations.list() })
        router.push({ pathname: '/messages/[id]', params: { id: result.conversationId } })
        return true
      } finally {
        startLock.busy = false
        setPending(false)
      }
    },
    [myId, queryClient, router, toast],
  )

  return useMemo(() => Object.assign((otherUserId: string) => start(otherUserId), { start, pending }), [start, pending])
}
