/**
 * CONTRAT (docs/handoff/ECRANS.md §2), utilisé par TAFF et SOCIAL :
 *
 *   const report = useReportAction()
 *   report({ type: 'message', id: message.id })          // ouvre la feuille /signaler
 *
 *   const block = useBlockAction()
 *   const done = await block(userId, 'Lina')              // confirmation native, puis blocage
 *
 * - `report(target)` : `type` parmi post | comment | message | profile | offer | community. `label`
 *   (facultatif) précise le titre de la feuille, ex. « le post de Lina ».
 * - `block(userId, displayName)` : alerte de confirmation (texte du site), `rpc('block_user')`,
 *   retrait immédiat de ses posts des listes, invalidation des requêtes qui peuvent le montrer
 *   (fil, posts, profils, amis, conversations, groupes, notifications, comptes bloqués), toast.
 *   Renvoie vrai si le blocage est fait (pour fermer l'écran du profil, par exemple).
 * Propriétaire : MOBILE-FIL.
 */
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useCallback } from 'react'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { humanizeError } from '@/shared/errors'
import { confirm, useToast } from '@/ui'
import { removeAuthorEverywhere } from '../posts/cache'
import type { ReportTargetType } from './reasons'

export type ReportTarget = { type: ReportTargetType; id: string; label?: string }

/** Ouvre l'écran natif de signalement (feuille `/signaler`). */
export function useReportAction(): (target: ReportTarget) => void {
  const router = useRouter()
  return useCallback(
    (target: ReportTarget) => {
      router.push({
        pathname: '/signaler',
        params: target.label ? { type: target.type, id: target.id, label: target.label } : { type: target.type, id: target.id },
      })
    },
    [router],
  )
}

/** Texte de confirmation du site (post-card.tsx et profile-actions.tsx du site). */
export function blockConfirmMessage(): string {
  return 'Cette personne ne pourra plus voir ton profil ni t’écrire, et vous ne serez plus ami·es. Tu ne verras plus ses posts. Elle ne sera pas prévenue. Tu pourras la débloquer dans tes paramètres.'
}

/** Requêtes à rafraîchir après un blocage (tout ce qui peut montrer la personne bloquée). */
export const BLOCK_INVALIDATED_ROOTS = [
  queryKeys.feed.all,
  queryKeys.posts.all,
  queryKeys.profiles.all,
  queryKeys.friends.all,
  queryKeys.conversations.all,
  queryKeys.communities.all,
  queryKeys.notifications.all,
  queryKeys.badges.all,
  queryKeys.moderation.all,
] as const

/** Bloque un membre après confirmation. */
export function useBlockAction(): (userId: string, displayName: string) => Promise<boolean> {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  return useCallback(
    async (userId: string, displayName: string) => {
      if (user && userId === user.id) {
        toast.show({ message: 'Tu ne peux pas te bloquer toi-même.', tone: 'danger' })
        return false
      }
      const name = displayName.trim() || 'ce compte'
      const ok = await confirm({ title: `Bloquer ${name} ?`, message: blockConfirmMessage(), confirmLabel: 'Bloquer', destructive: true })
      if (!ok) return false
      const { error } = await supabase.rpc('block_user', { target: userId })
      if (error) {
        toast.show({ message: humanizeError(error), tone: 'danger' })
        return false
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      removeAuthorEverywhere(queryClient, userId)
      await Promise.all(BLOCK_INVALIDATED_ROOTS.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
      toast.show({ message: `${name} est bloqué·e`, tone: 'success' })
      return true
    },
    [queryClient, toast, user],
  )
}
