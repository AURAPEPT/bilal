/**
 * Mises à jour du cache TanStack Query pour les posts : « j'aime » et « Je viens » optimistes,
 * suppression d'un post, blocage d'un auteur, compteur de commentaires. Les listes (fil, groupe,
 * profil) sont des `InfiniteData<PostPage>` sous `queryKeys.feed.all` ; le détail est sous
 * `queryKeys.posts.detail(id)`.
 * Propriétaire : MOBILE-FIL.
 */
import type { InfiniteData, QueryClient } from '@tanstack/react-query'
import type { PostPage, PostView } from '@/shared/posts/types'
import { postKeys } from './keys'

export type PostPages = InfiniteData<PostPage, unknown>

/* ---------- Fonctions pures (testées) ---------- */

/** Applique `fn` à chaque post des pages ; renvoie le même objet si rien ne change. */
export function mapPages(data: PostPages | undefined, fn: (post: PostView) => PostView | null): PostPages | undefined {
  if (!data) return data
  let changed = false
  const pages = data.pages.map((page) => {
    let pageChanged = false
    const posts: PostView[] = []
    for (const post of page.posts) {
      const next = fn(post)
      if (next !== post) pageChanged = true
      if (next) posts.push(next)
    }
    if (!pageChanged) return page
    changed = true
    return { ...page, posts }
  })
  return changed ? { ...data, pages } : data
}

export function patchPostInPages(data: PostPages | undefined, postId: string, patch: Partial<PostView>): PostPages | undefined {
  return mapPages(data, (post) => (post.id === postId ? { ...post, ...patch } : post))
}

export function removePostFromPages(data: PostPages | undefined, postId: string): PostPages | undefined {
  return mapPages(data, (post) => (post.id === postId ? null : post))
}

export function removeAuthorFromPages(data: PostPages | undefined, authorId: string): PostPages | undefined {
  return mapPages(data, (post) => (post.author?.id === authorId ? null : post))
}

/** Posts des pages, sans doublon (un post peut glisser d'une page à l'autre entre deux lectures). */
export function flattenPages(data: PostPages | undefined): PostView[] {
  if (!data) return []
  const seen = new Set<string>()
  const posts: PostView[] = []
  for (const page of data.pages) {
    for (const post of page.posts) {
      if (seen.has(post.id)) continue
      seen.add(post.id)
      posts.push(post)
    }
  }
  return posts
}

/** Nouvel état d'un post après un « j'aime » (ou son retrait). */
export function likePatch(post: Pick<PostView, 'like_count'>, liked: boolean, wasLiked: boolean): Pick<PostView, 'liked_by_me' | 'like_count'> {
  const delta = liked === wasLiked ? 0 : liked ? 1 : -1
  return { liked_by_me: liked, like_count: Math.max(0, post.like_count + delta) }
}

/** Nouvel état d'une sortie après « Je viens » (ou son retrait). */
export function participationPatch(
  post: Pick<PostView, 'participant_count'>,
  participating: boolean,
  wasParticipating: boolean,
): Pick<PostView, 'is_participating' | 'participant_count'> {
  const delta = participating === wasParticipating ? 0 : participating ? 1 : -1
  return { is_participating: participating, participant_count: Math.max(0, post.participant_count + delta) }
}

/* ---------- Sur le QueryClient ---------- */

/** Modifie un post partout où il est affiché (listes et détail). */
export function patchPostEverywhere(queryClient: QueryClient, postId: string, patch: Partial<PostView> | ((post: PostView) => Partial<PostView>)) {
  const apply = (post: PostView) => (post.id === postId ? { ...post, ...(typeof patch === 'function' ? patch(post) : patch) } : post)
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists() }, (data) => mapPages(data, apply))
  queryClient.setQueryData<PostView | null>(postKeys.detail(postId), (post) => (post ? apply(post) : post))
}

/** Retire un post supprimé de toutes les listes et oublie son détail. */
export function removePostEverywhere(queryClient: QueryClient, postId: string) {
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists() }, (data) => removePostFromPages(data, postId))
  queryClient.removeQueries({ queryKey: postKeys.detail(postId) })
  queryClient.removeQueries({ queryKey: postKeys.comments(postId) })
}

/** Retire les posts d'un auteur bloqué de toutes les listes. */
export function removeAuthorEverywhere(queryClient: QueryClient, authorId: string) {
  queryClient.setQueriesData<PostPages>({ queryKey: postKeys.lists() }, (data) => removeAuthorFromPages(data, authorId))
}

/** Un post déjà chargé dans une liste (affichage immédiat du détail). */
export function findCachedPost(queryClient: QueryClient, postId: string): PostView | undefined {
  const detail = queryClient.getQueryData<PostView | null>(postKeys.detail(postId))
  if (detail) return detail
  for (const [, data] of queryClient.getQueriesData<PostPages>({ queryKey: postKeys.lists() })) {
    const found = data?.pages.flatMap((page) => page.posts).find((post) => post.id === postId)
    if (found) return found
  }
  return undefined
}
