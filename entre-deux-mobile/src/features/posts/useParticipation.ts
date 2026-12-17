/**
 * Sorties : « Je viens » optimiste (migration 9). Le bouton et le compteur changent tout de suite
 * partout (listes et détail), retour haptique léger, puis envoi de l'état voulu (idempotent). En
 * cas d'échec, retour en arrière et message, sauf si un toucher plus récent a eu lieu (seul le
 * dernier compte), comme useLike et l'OutingBar du site. Après succès, la liste « Qui vient ? »
 * de la sortie est relue.
 * Propriétaire : COMMU (v1.1).
 */
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback } from 'react'
import { useAuth } from '@/lib/auth'
import type { PostView } from '@/shared/posts/types'
import { useToast } from '@/ui'
import { setParticipation } from './api'
import { participationPatch, patchPostEverywhere } from './cache'
import { describeError } from './errors'
import { postKeys } from './keys'

/** Numéro du dernier toucher par sortie (partagé par toutes les cartes). */
const sequences = new Map<string, number>()

export function useToggleParticipation(): (post: Pick<PostView, 'id' | 'is_participating' | 'participant_count'>) => void {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const userId = user?.id ?? null

  return useCallback(
    (post) => {
      if (!userId) return
      const next = !post.is_participating
      const previous = { is_participating: post.is_participating, participant_count: post.participant_count }
      const seq = (sequences.get(post.id) ?? 0) + 1
      sequences.set(post.id, seq)

      patchPostEverywhere(queryClient, post.id, (current) => participationPatch(current, next, current.is_participating))
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})

      setParticipation(post.id, userId, next)
        .then(() => {
          if (sequences.get(post.id) !== seq) return
          void queryClient.invalidateQueries({ queryKey: postKeys.participants(post.id) })
        })
        .catch((error: unknown) => {
          if (sequences.get(post.id) !== seq) return
          patchPostEverywhere(queryClient, post.id, previous)
          const what = next ? 'Participation non enregistrée.' : 'Désinscription non enregistrée.'
          toast.show({ message: `${what} ${describeError(error)}`, tone: 'danger' })
        })
    },
    [queryClient, toast, userId],
  )
}
