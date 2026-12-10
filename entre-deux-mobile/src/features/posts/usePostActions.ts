/**
 * Menu d'actions d'un post (menu natif d'iOS, aussi ouvert par un appui long) :
 * partager, copier le texte, signaler, bloquer l'auteur, supprimer si c'est le sien.
 * Propriétaire : MOBILE-FIL.
 */
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback } from 'react'
import type { PostView } from '@/shared/posts/types'
import { confirm, useActionSheet, useToast, type ActionSheetAction } from '@/ui'
import { useBlockAction, useReportAction } from '../signalement/actions'
import { deletePost } from './api'
import { removePostEverywhere } from './cache'
import { describeError } from './errors'
import { copyText, sharePost } from './share'

export type PostActionCallbacks = {
  /** Après suppression (ex. quitter l'écran du post). */
  onDeleted?: () => void
  /** Après blocage de l'auteur. */
  onAuthorBlocked?: () => void
}

/** Libellés du menu selon le post (fonction pure, testée). */
export function postMenuLabels(post: Pick<PostView, 'is_mine' | 'body' | 'author'>): string[] {
  const labels = ['Partager']
  if (post.body.trim()) labels.push('Copier le texte')
  if (post.is_mine) labels.push('Supprimer le post')
  else {
    labels.push('Signaler le post')
    if (post.author) labels.push(`Bloquer @${post.author.username}`)
  }
  return labels
}

export function usePostActions() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const { showActionSheet } = useActionSheet()
  const report = useReportAction()
  const block = useBlockAction()

  const share = useCallback(
    async (post: Pick<PostView, 'id' | 'author'>) => {
      const done = await sharePost(post.id, post.author?.display_name)
      if (!done) toast.show({ message: 'Partage impossible pour l’instant.', tone: 'danger' })
    },
    [toast],
  )

  const remove = useCallback(
    async (post: Pick<PostView, 'id'>, callbacks: PostActionCallbacks = {}) => {
      const ok = await confirm({
        title: 'Supprimer ce post ?',
        message: 'Il disparaîtra pour tout le monde, avec ses commentaires. Impossible de revenir en arrière.',
        confirmLabel: 'Supprimer',
        cancelLabel: 'Garder le post',
        destructive: true,
      })
      if (!ok) return
      try {
        await deletePost(post.id)
        removePostEverywhere(queryClient, post.id)
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
        toast.show({ message: 'Post supprimé', tone: 'success' })
        callbacks.onDeleted?.()
      } catch (error) {
        toast.show({ message: describeError(error), tone: 'danger' })
      }
    },
    [queryClient, toast],
  )

  const open = useCallback(
    (post: PostView, callbacks: PostActionCallbacks = {}) => {
      const name = post.author?.display_name ?? 'Compte supprimé'
      const actions: ActionSheetAction[] = [{ label: 'Partager', onPress: () => void share(post) }]
      if (post.body.trim()) {
        actions.push({
          label: 'Copier le texte',
          onPress: () => {
            void copyText(post.body).then((copied) =>
              toast.show(copied ? { message: 'Texte copié', tone: 'success' } : { message: 'Copie impossible.', tone: 'danger' }),
            )
          },
        })
      }
      if (post.is_mine) {
        actions.push({ label: 'Supprimer le post', destructive: true, onPress: () => void remove(post, callbacks) })
      } else {
        actions.push({ label: 'Signaler le post', onPress: () => report({ type: 'post', id: post.id, label: post.author ? `le post de ${name}` : 'ce post' }) })
        const author = post.author
        if (author) {
          actions.push({
            label: `Bloquer @${author.username}`,
            destructive: true,
            onPress: () => {
              void block(author.id, author.display_name).then((blocked) => {
                if (blocked) callbacks.onAuthorBlocked?.()
              })
            },
          })
        }
      }
      showActionSheet({ title: `Post de ${name}`, actions })
    },
    [block, remove, report, share, showActionSheet, toast],
  )

  return { open, share, remove }
}
