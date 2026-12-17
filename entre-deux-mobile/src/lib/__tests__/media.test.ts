import { describe, expect, it, jest } from '@jest/globals'
import { MEDIA_LIMITS } from '@/shared/media-limits'
import {
  MEDIA_PATH_PATTERN,
  MediaError,
  buildMediaPath,
  extensionForMime,
  isOwnMediaPath,
  maxFilesFor,
  mimeFromName,
  validateSelection,
} from '../media'

jest.mock('../supabase', () => ({ supabase: {} }))

const USER = '0f8fad5b-d9cb-469f-a165-70867728950e'
const FILE = '7c9e6679-7425-40de-944b-e07fc1f90ae7'

describe('chemins de fichiers', () => {
  it('construit {uid}/{uuid}.{ext} accepté par la règle du serveur', () => {
    expect(buildMediaPath(USER, FILE, 'image/jpeg')).toBe(`${USER}/${FILE}.jpg`)
    expect(buildMediaPath(USER.toUpperCase(), FILE, 'video/quicktime')).toBe(`${USER}/${FILE}.mov`)
    expect(MEDIA_PATH_PATTERN.test(buildMediaPath(USER, FILE, 'image/webp'))).toBe(true)
  })

  it('refuse un type inconnu ou un identifiant invalide', () => {
    expect(() => buildMediaPath(USER, FILE, 'image/heic')).toThrow(MediaError)
    expect(() => buildMediaPath('moi', FILE, 'image/jpeg')).toThrow(MediaError)
    expect(() => buildMediaPath(USER, '../../etc', 'image/jpeg')).toThrow(MediaError)
  })

  it('associe chaque type accepté par les buckets à une extension', () => {
    for (const bucket of Object.keys(MEDIA_LIMITS) as (keyof typeof MEDIA_LIMITS)[]) {
      for (const mime of MEDIA_LIMITS[bucket].types) expect(extensionForMime(mime)).not.toBeNull()
    }
    expect(extensionForMime('IMAGE/PNG')).toBe('png')
    expect(extensionForMime('application/pdf')).toBeNull()
  })

  it('devine le type depuis le nom de fichier', () => {
    expect(mimeFromName('IMG_0001.HEIC')).toBe('image/heic')
    expect(mimeFromName('video.mov')).toBe('video/quicktime')
    expect(mimeFromName('file:///tmp/photo.jpeg?x=1')).toBe('image/jpeg')
    expect(mimeFromName('sans-extension')).toBeNull()
  })

  it('reconnaît un fichier de la personne connectée', () => {
    expect(isOwnMediaPath(`${USER}/${FILE}.png`, USER)).toBe(true)
    expect(isOwnMediaPath(`${FILE}/${USER}.png`, USER)).toBe(false)
    expect(isOwnMediaPath(`${USER}/${FILE}.exe`, USER)).toBe(false)
  })
})

describe('validateSelection', () => {
  const image = { kind: 'image' as const, fileSize: 1_000_000, mimeType: 'image/jpeg' }
  const video = { kind: 'video' as const, fileSize: 10_000_000, mimeType: 'video/mp4' }

  it('accepte jusqu’à 4 photos ou 1 vidéo dans un post', () => {
    expect(maxFilesFor('post-media')).toBe(4)
    expect(validateSelection([image, image, image, image], 'post-media')).toBeNull()
    expect(validateSelection([video], 'post-media')).toBeNull()
  })

  it('refuse les mélanges, les excès et les vidéos trop lourdes', () => {
    expect(validateSelection([], 'post-media')).toBe('Choisis au moins une photo.')
    expect(validateSelection([image, image, image, image, image], 'post-media')).toBe('4 photos au maximum.')
    expect(validateSelection([video, image], 'post-media')).toMatch(/Une vidéo se publie seule/)
    expect(validateSelection([{ ...video, fileSize: 51 * 1024 * 1024 }], 'post-media')).toBe('Cette vidéo est trop lourde (50 Mo maximum).')
    expect(validateSelection([{ ...video, mimeType: 'video/x-msvideo' }], 'post-media')).toMatch(/format de vidéo/)
  })

  it('n’accepte qu’une photo pour l’avatar et les messages, jamais de vidéo', () => {
    expect(validateSelection([image], 'avatars')).toBeNull()
    expect(validateSelection([image, image], 'avatars')).toBe('Choisis une seule photo.')
    expect(validateSelection([video], 'avatars')).toBe('Ici, tu peux envoyer seulement des photos.')
    expect(validateSelection([video], 'message-media')).toBe('Ici, tu peux envoyer seulement des photos.')
  })
})
