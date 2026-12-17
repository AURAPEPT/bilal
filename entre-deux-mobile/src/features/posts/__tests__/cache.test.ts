import { describe, expect, it } from '@jest/globals'
import { QueryClient } from '@tanstack/react-query'
import type { CommentPage, CommentView, PostPage, PostView } from '@/shared/posts/types'
import {
  findCachedPost,
  flattenPages,
  likePatch,
  patchPostEverywhere,
  patchPostInPages,
  removeAuthorEverywhere,
  removeAuthorFromPages,
  removePostEverywhere,
  removePostFromPages,
  type PostPages,
} from '../cache'
import { appendComment, flattenComments, removeComment } from '../comments'
import { postKeys } from '../keys'

function post(id: string, authorId = 'a1', extra: Partial<PostView> = {}): PostView {
  return {
    id,
    body: `Post ${id}`,
    category: 'discut',
    visibility: 'public',
    community_id: null,
    created_at: '2026-12-10T10:00:00.000Z',
    edited_at: null,
    author: { id: authorId, username: `user_${authorId}`, display_name: `Membre ${authorId}`, avatar_url: null },
    media: [],
    like_count: 0,
    comment_count: 0,
    liked_by_me: false,
    participant_count: 0,
    is_participating: false,
    is_mine: false,
    community: null,
    ...extra,
  }
}

function pages(...lists: PostView[][]): PostPages {
  return { pages: lists.map((posts): PostPage => ({ posts, nextCursor: null })), pageParams: lists.map(() => null) }
}

describe('fonctions pures du cache', () => {
  it('patchPostInPages change le post visé et garde les autres pages telles quelles', () => {
    const data = pages([post('p1')], [post('p2')])
    const next = patchPostInPages(data, 'p2', { like_count: 4 })
    expect(next?.pages[1].posts[0].like_count).toBe(4)
    expect(next?.pages[0]).toBe(data.pages[0])
  })

  it('renvoie le même objet si rien ne change', () => {
    const data = pages([post('p1')])
    expect(patchPostInPages(data, 'absent', { like_count: 1 })).toBe(data)
    expect(patchPostInPages(undefined, 'p1', {})).toBeUndefined()
  })

  it('retire un post supprimé et les posts d’un auteur bloqué', () => {
    const data = pages([post('p1', 'a1'), post('p2', 'a2')], [post('p3', 'a1')])
    expect(flattenPages(removePostFromPages(data, 'p1')).map((p) => p.id)).toEqual(['p2', 'p3'])
    expect(flattenPages(removeAuthorFromPages(data, 'a1')).map((p) => p.id)).toEqual(['p2'])
  })

  it('flattenPages enlève les doublons entre pages', () => {
    expect(flattenPages(pages([post('p1'), post('p2')], [post('p2'), post('p3')])).map((p) => p.id)).toEqual(['p1', 'p2', 'p3'])
    expect(flattenPages(undefined)).toEqual([])
  })

  it('likePatch : +1, -1, jamais négatif, rien si l’état ne change pas', () => {
    expect(likePatch({ like_count: 2 }, true, false)).toEqual({ liked_by_me: true, like_count: 3 })
    expect(likePatch({ like_count: 2 }, false, true)).toEqual({ liked_by_me: false, like_count: 1 })
    expect(likePatch({ like_count: 0 }, false, true)).toEqual({ liked_by_me: false, like_count: 0 })
    expect(likePatch({ like_count: 5 }, true, true)).toEqual({ liked_by_me: true, like_count: 5 })
  })
})

describe('cache partagé (QueryClient)', () => {
  it('un « j’aime » se voit dans le fil, le profil et le détail', () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(postKeys.list({ kind: 'feed' }), pages([post('p1')]))
    client.setQueryData(postKeys.list({ kind: 'author', authorId: 'a1' }), pages([post('p1')]))
    client.setQueryData(postKeys.detail('p1'), post('p1'))
    patchPostEverywhere(client, 'p1', (p) => likePatch(p, true, p.liked_by_me))
    expect(client.getQueryData<PostPages>(postKeys.list({ kind: 'feed' }))?.pages[0].posts[0]).toMatchObject({ like_count: 1, liked_by_me: true })
    expect(client.getQueryData<PostPages>(postKeys.list({ kind: 'author', authorId: 'a1' }))?.pages[0].posts[0].like_count).toBe(1)
    expect(client.getQueryData<PostView>(postKeys.detail('p1'))?.liked_by_me).toBe(true)
  })

  it('suppression et blocage retirent les posts partout', () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(postKeys.list({ kind: 'feed' }), pages([post('p1', 'a1'), post('p2', 'a2')]))
    client.setQueryData(postKeys.detail('p1'), post('p1'))
    removePostEverywhere(client, 'p1')
    expect(client.getQueryData(postKeys.detail('p1'))).toBeUndefined()
    removeAuthorEverywhere(client, 'a2')
    expect(flattenPages(client.getQueryData<PostPages>(postKeys.list({ kind: 'feed' })))).toEqual([])
  })

  it('findCachedPost trouve un post déjà affiché dans une liste', () => {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } })
    client.setQueryData(postKeys.list({ kind: 'feed', category: 'tip' }), pages([post('p9')]))
    expect(findCachedPost(client, 'p9')?.id).toBe('p9')
    expect(findCachedPost(client, 'absent')).toBeUndefined()
  })
})

describe('commentaires', () => {
  const comment = (id: string): CommentView => ({
    id,
    post_id: 'p1',
    body: `Commentaire ${id}`,
    created_at: '2026-12-10T10:00:00.000Z',
    author: null,
    is_mine: false,
    can_delete: false,
  })
  const data = {
    pages: [{ comments: [comment('c1'), comment('c2')], nextCursor: null }, { comments: [comment('c2'), comment('c3')], nextCursor: null }] as CommentPage[],
    pageParams: [null, null],
  }

  it('aplatit sans doublon, ajoute à la fin, retire', () => {
    expect(flattenComments(data).map((c) => c.id)).toEqual(['c1', 'c2', 'c3'])
    expect(flattenComments(appendComment(data, comment('c4'))).map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4'])
    // Un commentaire déjà présent dans la dernière page n'est pas dupliqué.
    expect(appendComment(data, comment('c3'))?.pages[1].comments.map((c) => c.id)).toEqual(['c2', 'c3'])
    expect(flattenComments(removeComment(data, 'c2')).map((c) => c.id)).toEqual(['c1', 'c3'])
  })
})
