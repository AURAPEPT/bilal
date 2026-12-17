import { describe, expect, it } from '@jest/globals'
import type { PostView } from '@/shared/posts/types'
import {
  afterCursorFilter,
  beforeCursorFilter,
  isUuid,
  nextPostCursor,
  normalizeBody,
  toCommentView,
  toPostView,
  type CommentRow,
  type PostRow,
} from '../api'
import { commentMenuLabels } from '../CommentItem'
import { scopeFilters } from '../keys'
import { commentsLabel, isLongPost, likeLabel } from '../PostCard'
import { isPermanentSuspension, suspensionMessage } from '../SuspensionNotice'
import { keyboardOverlap } from '../useKeyboardInset'
import { postMenuLabels } from '../usePostActions'

const AUTHOR_ID = '11111111-1111-4111-8111-111111111111'
const AVATAR = '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg'

function row(extra: Partial<PostRow> = {}): PostRow {
  return {
    id: 'p1',
    body: 'Bonjour',
    category: 'tip',
    visibility: 'public',
    community_id: null,
    created_at: '2026-12-10T10:00:00.000Z',
    edited_at: null,
    like_count: 2,
    comment_count: 1,
    participant_count: 0,
    author_id: AUTHOR_ID,
    author: { id: AUTHOR_ID, username: 'lina', display_name: 'Lina', avatar_path: AVATAR },
    post_media: [
      { id: 'm2', path: 'u/b.jpg', kind: 'image', width: 800, height: 600, position: 1 },
      { id: 'm1', path: 'u/a.jpg', kind: 'image', width: 800, height: 600, position: 0 },
      { id: 'm3', path: 'u/refuse.jpg', kind: 'image', width: null, height: null, position: 2 },
    ],
    community: [{ id: 'c1', slug: 'paris', name: 'Paris' }],
    ...extra,
  }
}

describe('toPostView', () => {
  it('trie les médias, ignore ceux sans URL signée, calcule liked_by_me et is_mine', () => {
    const view = toPostView(row(), {
      liked: new Set(['p1']),
      urls: { 'u/a.jpg': 'https://signe/a', 'u/b.jpg': 'https://signe/b' },
      viewerId: AUTHOR_ID,
    })
    expect(view.media.map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(view.liked_by_me).toBe(true)
    expect(view.is_mine).toBe(true)
    expect(view.community).toEqual({ id: 'c1', slug: 'paris', name: 'Paris' })
    expect(view.author).toEqual({
      id: AUTHOR_ID,
      username: 'lina',
      display_name: 'Lina',
      avatar_url: `https://projet-test.supabase.co/storage/v1/object/public/avatars/${AVATAR}`,
    })
  })

  it('auteur supprimé ou invisible : author null', () => {
    const view = toPostView(row({ author: null, post_media: null, community: null }), { liked: new Set(), urls: {}, viewerId: 'autre' })
    expect(view.author).toBeNull()
    expect(view.media).toEqual([])
    expect(view.is_mine).toBe(false)
    expect(view.liked_by_me).toBe(false)
  })
})

describe('toCommentView', () => {
  const comment: CommentRow = { id: 'c1', post_id: 'p1', body: 'Merci', created_at: '2026-12-10T10:00:00Z', author_id: 'x', author: null }
  it('l’auteur du commentaire ou du post peut supprimer', () => {
    expect(toCommentView(comment, 'x', false)).toMatchObject({ is_mine: true, can_delete: true })
    expect(toCommentView(comment, 'y', true)).toMatchObject({ is_mine: false, can_delete: true })
    expect(toCommentView(comment, 'y', false)).toMatchObject({ is_mine: false, can_delete: false })
  })
})

describe('pagination par curseur (created_at, id)', () => {
  it('filtres PostgREST avec la date entre guillemets', () => {
    expect(beforeCursorFilter({ before: '2026-12-10T10:00:00+00:00', beforeId: 'p9' })).toBe(
      'created_at.lt."2026-12-10T10:00:00+00:00",and(created_at.eq."2026-12-10T10:00:00+00:00",id.lt.p9)',
    )
    expect(afterCursorFilter({ after: '2026-12-10T10:00:00+00:00', afterId: 'c1' })).toBe(
      'created_at.gt."2026-12-10T10:00:00+00:00",and(created_at.eq."2026-12-10T10:00:00+00:00",id.gt.c1)',
    )
  })

  it('curseur suivant : le dernier post, seulement s’il en reste', () => {
    const rows = [
      { created_at: '2026-12-10T10:00:00Z', id: 'p1' },
      { created_at: '2026-12-09T10:00:00Z', id: 'p2' },
    ]
    expect(nextPostCursor(rows, true)).toEqual({ before: '2026-12-09T10:00:00Z', beforeId: 'p2' })
    expect(nextPostCursor(rows, false)).toBeNull()
    expect(nextPostCursor([], true)).toBeNull()
  })
})

describe('petites fonctions', () => {
  it('isUuid, normalizeBody, scopeFilters', () => {
    expect(isUuid(AUTHOR_ID)).toBe(true)
    expect(isUuid('p1')).toBe(false)
    expect(isUuid(undefined)).toBe(false)
    expect(normalizeBody('  ligne 1\r\nligne 2\r  ')).toBe('ligne 1\nligne 2')
    expect(scopeFilters({ kind: 'feed' })).toEqual({ kind: 'feed' })
    expect(scopeFilters({ kind: 'feed', category: 'tip' })).toEqual({ kind: 'feed', category: 'tip' })
    expect(scopeFilters({ kind: 'author', authorId: 'a' })).toEqual({ kind: 'author', authorId: 'a' })
  })

  it('libellés VoiceOver de la carte', () => {
    expect(likeLabel(0)).toBe('J’aime, 0 mention')
    expect(likeLabel(3)).toBe('J’aime, 3 mentions')
    expect(commentsLabel(0)).toBe('Commenter, 0 commentaire')
    expect(commentsLabel(2)).toBe('Voir les 2 commentaires')
    expect(isLongPost('court')).toBe(false)
    expect(isLongPost('a'.repeat(500))).toBe(true)
    expect(isLongPost('1\n2\n3\n4\n5\n6\n7\n8\n9')).toBe(true)
  })

  it('décalage du clavier', () => {
    expect(keyboardOverlap({ endCoordinates: { screenX: 0, screenY: 500, width: 390, height: 344 } }, 844)).toBe(344)
    expect(keyboardOverlap({ endCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 } }, 844)).toBe(0)
    expect(keyboardOverlap({ endCoordinates: { screenX: 0, screenY: 900, width: 390, height: 0 } }, 844)).toBe(0)
  })

  it('message de suspension', () => {
    expect(isPermanentSuspension('9999-12-31T00:00:00Z')).toBe(true)
    expect(suspensionMessage('9999-12-31T00:00:00Z')).toMatch(/^Ton compte est suspendu définitivement/)
    expect(suspensionMessage('2026-12-24T12:00:00Z', new Date(2026, 11, 10).getTime())).toMatch(/jusqu’au 24 déc\./)
  })
})

describe('menus', () => {
  const author = { id: 'a', username: 'lina', display_name: 'Lina', avatar_url: null }
  it('post d’un autre : partager, copier, signaler, bloquer', () => {
    const post: Pick<PostView, 'is_mine' | 'body' | 'author'> = { is_mine: false, body: 'Salut', author }
    expect(postMenuLabels(post)).toEqual(['Partager', 'Copier le texte', 'Signaler le post', 'Bloquer @lina'])
  })

  it('son propre post (photo seule) : partager, supprimer', () => {
    expect(postMenuLabels({ is_mine: true, body: '  ', author })).toEqual(['Partager', 'Supprimer le post'])
  })

  it('commentaire : signaler celui des autres, supprimer si autorisé', () => {
    expect(commentMenuLabels({ body: 'Merci', is_mine: false, can_delete: true })).toEqual([
      'Copier le texte',
      'Signaler le commentaire',
      'Supprimer le commentaire',
    ])
    expect(commentMenuLabels({ body: 'Merci', is_mine: true, can_delete: true })).toEqual(['Copier le texte', 'Supprimer le commentaire'])
  })
})
