/**
 * « J'aime » optimiste : le cœur et le compteur changent tout de suite partout (listes et détail),
 * retour haptique léger, puis envoi de l'état voulu (idempotent). En cas d'échec, retour en
 * arrière et message, sauf si un toucher plus récent a eu lieu (seul le dernier compte), comme
 * PostCard du site.
 * Propriétaire : MOBILE-FIL.
 */
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback } from 'react'
import { useAuth } from '@/lib/auth'
import type { PostView } from '@/shared/posts/types'
import { useToast } from '@/ui'
import { setPostLike } from './api'
import { likePatch, patchPostEverywhere } from './cache'
import { describeError } from './errors'

/** Numéro du dernier toucher par post (partagé par toutes les cartes). */
const sequences = new Map<string, number>()

export function useToggleLike(): (post: Pick<PostView, 'id' | 'liked_by_me' | 'like_count'>) => void {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const userId = user?.id ?? null

  return useCallback(
    (post) => {
      if (!userId) return
      const next = !post.liked_by_me
      const previous = { liked_by_me: post.liked_by_me, like_count: post.like_count }
      const seq = (sequences.get(post.id) ?? 0) + 1
      sequences.set(post.id, seq)

      patchPostEverywhere(queryClient, post.id, (current) => likePatch(current, next, current.liked_by_me))
      if (next) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})

      setPostLike(post.id, userId, next).catch((error: unknown) => {
        if (sequences.get(post.id) !== seq) return
        patchPostEverywhere(queryClient, post.id, previous)
        toast.show({ message: `J’aime non enregistré. ${describeError(error)}`, tone: 'danger' })
      })
    },
    [queryClient, toast, userId],
  )
}
