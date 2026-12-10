/**
 * Commentaires d'un post : pages (ordre chronologique, curseur (created_at, id)), ajout et
 * suppression avec mise à jour immédiate du cache et du compteur du post.
 * Propriétaire : MOBILE-FIL.
 */
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback } from 'react'
import { useAuth } from '@/lib/auth'
import type { CommentCursor, CommentPage, CommentView } from '@/shared/posts/types'
import { addComment, deleteComment, fetchCommentPage } from './api'
import { patchPostEverywhere } from './cache'
import { postKeys } from './keys'

export type CommentPages = InfiniteData<CommentPage, unknown>

/* ---------- Fonctions pures (testées) ---------- */

export function flattenComments(data: CommentPages | undefined): CommentView[] {
  if (!data) return []
  const seen = new Set<string>()
  const comments: CommentView[] = []
  for (const page of data.pages) {
    for (const comment of page.comments) {
      if (seen.has(comment.id)) continue
      seen.add(comment.id)
      comments.push(comment)
    }
  }
  return comments
}

/** Ajoute un commentaire à la fin de la dernière page chargée (sans doublon). */
export function appendComment(data: CommentPages | undefined, comment: CommentView): CommentPages | undefined {
  if (!data || data.pages.length === 0) return data
  const lastIndex = data.pages.length - 1
  const pages = data.pages.map((page, index) =>
    index === lastIndex ? { ...page, comments: [...page.comments.filter((c) => c.id !== comment.id), comment] } : page,
  )
  return { ...data, pages }
}

export function removeComment(data: CommentPages | undefined, commentId: string): CommentPages | undefined {
  if (!data) return data
  return { ...data, pages: data.pages.map((page) => ({ ...page, comments: page.comments.filter((c) => c.id !== commentId) })) }
}

/* ---------- Hooks ---------- */

export function useCommentPages(postId: string, postIsMine: boolean, enabled: boolean) {
  const { user } = useAuth()
  const viewerId = user?.id ?? null
  return useInfiniteQuery({
    queryKey: postKeys.comments(postId),
    queryFn: ({ pageParam }) => fetchCommentPage(postId, pageParam, viewerId ?? '', postIsMine),
    initialPageParam: null as CommentCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: enabled && viewerId !== null,
  })
}

/** Ajoute un commentaire ; lève l'erreur (affichée par le champ de saisie). */
export function useAddComment(postId: string) {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useCallback(
    async (body: string) => {
      if (!user) throw new Error('not_authenticated')
      const comment = await addComment(postId, user.id, body)
      const key = postKeys.comments(postId)
      const current = queryClient.getQueryData<CommentPages>(key)
      if (current && current.pages.length > 0) queryClient.setQueryData<CommentPages>(key, (data) => appendComment(data, comment))
      else await queryClient.invalidateQueries({ queryKey: key })
      patchPostEverywhere(queryClient, postId, (post) => ({ comment_count: post.comment_count + 1 }))
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
      return comment
    },
    [postId, queryClient, user],
  )
}

/** Supprime un commentaire ; lève l'erreur (affichée par l'appelant). */
export function useDeleteComment(postId: string) {
  const queryClient = useQueryClient()
  return useCallback(
    async (commentId: string) => {
      await deleteComment(commentId)
      queryClient.setQueryData<CommentPages>(postKeys.comments(postId), (data) => removeComment(data, commentId))
      patchPostEverywhere(queryClient, postId, (post) => ({ comment_count: Math.max(0, post.comment_count - 1) }))
    },
    [postId, queryClient],
  )
}
