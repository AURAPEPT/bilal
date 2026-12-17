import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { PickedMedia } from '@/lib/media'
import { EMPTY_POST_MESSAGE, NOT_MEMBER_MESSAGE, checkDraft, errorField, publishPost } from '../composer/publish'

type Result = { error: { code?: string; message: string } | null }

const mockUpload = jest.fn<(bucket: string, items: PickedMedia[]) => Promise<{ path: string; kind: 'image' | 'video'; width?: number; height?: number }[]>>()
const mockRemove = jest.fn<(bucket: string, paths: string[]) => Promise<void>>()
const mockInsert = jest.fn<(table: string, values: unknown) => Promise<Result>>()
const mockDelete = jest.fn<(table: string, filters: [string, unknown][]) => void>()

jest.mock('expo-crypto', () => ({ randomUUID: () => '33333333-3333-4333-8333-333333333333' }))

jest.mock('@/lib/media', () => {
  const actual = jest.requireActual<typeof import('@/lib/media')>('@/lib/media')
  return {
    ...actual,
    uploadMedia: (bucket: string, items: PickedMedia[]) => mockUpload(bucket, items),
    removeUploadedMedia: (bucket: string, paths: string[]) => mockRemove(bucket, paths),
  }
})

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: (values: unknown) => mockInsert(table, values),
      delete: () => {
        const filters: [string, unknown][] = []
        const chain = {
          eq: (column: string, value: unknown) => {
            filters.push([column, value])
            if (filters.length === 2) {
              mockDelete(table, filters)
              return Promise.resolve({ error: null })
            }
            return chain
          },
        }
        return chain
      },
    }),
  },
}))

const photo: PickedMedia = { uri: 'file:///a.jpg', kind: 'image', mimeType: 'image/jpeg', fileSize: 1000, width: 800, height: 600, duration: null }
const video: PickedMedia = { uri: 'file:///v.mp4', kind: 'video', mimeType: 'video/mp4', fileSize: 1000, width: 1080, height: 1920, duration: 3000 }

describe('checkDraft (règles du site)', () => {
  it('texte OU média obligatoire', () => {
    expect(checkDraft('   ', [])).toEqual({ ok: false, field: 'body', message: EMPTY_POST_MESSAGE })
    expect(checkDraft('', [photo])).toEqual({ ok: true })
    expect(checkDraft('Salut', [])).toEqual({ ok: true })
  })

  it('1 000 caractères au plus', () => {
    expect(checkDraft('a'.repeat(1000), [])).toEqual({ ok: true })
    expect(checkDraft('a'.repeat(1001), [])).toMatchObject({ ok: false, field: 'body', message: 'Ton post dépasse 1000 caractères.' })
  })

  it('4 photos ou 1 vidéo', () => {
    expect(checkDraft('', [photo, photo, photo, photo])).toEqual({ ok: true })
    expect(checkDraft('', [photo, photo, photo, photo, photo])).toMatchObject({ ok: false, field: 'media' })
    expect(checkDraft('', [video, photo])).toMatchObject({ ok: false, field: 'media' })
  })
})

describe('errorField', () => {
  it('content_filtered → texte, invalid_media → médias', () => {
    expect(errorField({ code: 'P0001', message: 'content_filtered' })).toBe('body')
    expect(errorField({ code: 'P0001', message: 'invalid_media' })).toBe('media')
    expect(errorField(new Error('réseau'))).toBeNull()
  })
})

describe('publishPost', () => {
  const base = { userId: 'u1', body: 'Bonjour', category: 'discut' as const, visibility: 'friends' as const, communityId: null }

  beforeEach(() => {
    mockUpload.mockResolvedValue([{ path: 'u1/a.jpg', kind: 'image', width: 800, height: 600 }])
    mockRemove.mockResolvedValue(undefined)
    mockInsert.mockResolvedValue({ error: null })
  })

  it('texte seul : un post, aucun envoi de fichier', async () => {
    const phases: string[] = []
    await expect(publishPost({ ...base, media: [], onPhase: (p) => phases.push(p) })).resolves.toEqual({ id: '33333333-3333-4333-8333-333333333333' })
    expect(mockUpload).not.toHaveBeenCalled()
    expect(mockInsert).toHaveBeenCalledTimes(1)
    expect(mockInsert.mock.calls[0]).toEqual([
      'posts',
      { id: '33333333-3333-4333-8333-333333333333', author_id: 'u1', body: 'Bonjour', category: 'discut', visibility: 'friends', community_id: null },
    ])
    expect(phases).toEqual(['posting'])
  })

  it('avec photo : envoi, post, puis post_media avec le même chemin', async () => {
    await publishPost({ ...base, media: [photo] })
    expect(mockUpload).toHaveBeenCalledWith('post-media', [photo])
    expect(mockInsert.mock.calls[1]).toEqual([
      'post_media',
      [{ post_id: '33333333-3333-4333-8333-333333333333', owner_id: 'u1', path: 'u1/a.jpg', kind: 'image', width: 800, height: 600, position: 0 }],
    ])
  })

  it('dans un groupe : visibilité publique imposée, refus RLS → message « rejoins ce groupe »', async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: '42501', message: 'new row violates row-level security policy' } })
    await expect(publishPost({ ...base, communityId: 'g1', media: [photo] })).rejects.toThrow(NOT_MEMBER_MESSAGE)
    expect(mockInsert.mock.calls[0][1]).toMatchObject({ visibility: 'public', community_id: 'g1' })
    expect(mockRemove).toHaveBeenCalledWith('post-media', ['u1/a.jpg'])
  })

  it('média refusé par la base : post retiré et fichiers supprimés', async () => {
    mockInsert.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { code: 'P0001', message: 'invalid_media' } })
    await expect(publishPost({ ...base, media: [photo] })).rejects.toMatchObject({ message: 'invalid_media' })
    expect(mockDelete).toHaveBeenCalledWith('posts', [
      ['id', '33333333-3333-4333-8333-333333333333'],
      ['author_id', 'u1'],
    ])
    expect(mockRemove).toHaveBeenCalledWith('post-media', ['u1/a.jpg'])
  })

  it('brouillon vide : rien n’est envoyé', async () => {
    await expect(publishPost({ ...base, body: ' ', media: [] })).rejects.toThrow(EMPTY_POST_MESSAGE)
    expect(mockInsert).not.toHaveBeenCalled()
  })
})
