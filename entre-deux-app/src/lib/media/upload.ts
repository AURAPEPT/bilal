/**
 * Validation, préparation et envoi des médias depuis le NAVIGATEUR, directement vers
 * Supabase Storage (la RLS Storage n'autorise l'écriture que dans le dossier {uid}/).
 *
 * À utiliser uniquement dans des composants 'use client' : les fonctions s'appuient sur
 * canvas / createImageBitmap / <video> et sur le client Supabase du navigateur.
 *
 * Confidentialité : toute image (sauf GIF) est redessinée sur un canvas puis réencodée,
 * ce qui supprime les métadonnées EXIF (dont la position GPS) ; l'orientation EXIF est
 * appliquée avant. Les vidéos et les GIF sont envoyés tels quels.
 */
import { createClient } from '@/lib/supabase/client'

export type MediaBucket = 'avatars' | 'post-media' | 'message-media'
export type MediaKind = 'image' | 'video'

const MIB = 1024 * 1024

/** Limites des buckets (identiques à supabase/migrations/…_storage_realtime.sql). */
export const MEDIA_LIMITS = {
  avatars: {
    maxBytes: 2 * MIB,
    types: ['image/jpeg', 'image/png', 'image/webp'],
  },
  'post-media': {
    maxBytes: 50 * MIB,
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'],
  },
  'message-media': {
    maxBytes: 10 * MIB,
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
} as const satisfies Record<MediaBucket, { maxBytes: number; types: readonly string[] }>

/** Plus grand côté (px) d'une image après préparation. */
export const MAX_IMAGE_DIMENSION = 2048
/** Plus grand côté (px) d'un avatar (affiché au plus en 96 px). */
export const MAX_AVATAR_DIMENSION = 1024
/** Poids maximal d'une photo AVANT réduction (elle sera réencodée, donc allégée). */
const MAX_SOURCE_IMAGE_BYTES = 40 * MIB

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
}

const TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}

/** Images que l'on sait réencoder (et donc nettoyer de leurs métadonnées). */
const REENCODABLE = new Set(['image/jpeg', 'image/png', 'image/webp'])

function formatMiB(bytes: number): string {
  return `${Math.round((bytes / MIB) * 10) / 10} Mo`.replace('.', ',')
}

/** Type MIME normalisé (corrige « image/jpg », devine depuis l'extension si le navigateur n'en donne pas). */
function mediaType(file: File): string {
  const type = file.type.toLowerCase()
  if (type === 'image/jpg' || type === 'image/pjpeg') return 'image/jpeg'
  if (type) return type
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return TYPE_BY_EXTENSION[extension] ?? ''
}

function allowedTypesLabel(bucket: MediaBucket): string {
  const labels = MEDIA_LIMITS[bucket].types.map((t) => EXTENSION_BY_TYPE[t].toUpperCase())
  return [...new Set(labels)].join(', ')
}

export type MediaValidation = { ok: true; kind: MediaKind; type: string } | { ok: false; error: string }

/**
 * Vérifie type et poids d'un fichier pour un bucket (message d'erreur en français, prêt à
 * afficher). Les photos JPEG/PNG/WebP peuvent dépasser la limite du bucket : elles seront
 * réduites par prepareImage() ; le poids final est revérifié par uploadMedia().
 */
export function validateMedia(file: File, bucket: MediaBucket): MediaValidation {
  const limits = MEDIA_LIMITS[bucket]
  const type = mediaType(file)
  if (!(limits.types as readonly string[]).includes(type)) {
    return { ok: false, error: `Format non pris en charge. Formats acceptés : ${allowedTypesLabel(bucket)}.` }
  }
  if (file.size === 0) return { ok: false, error: 'Ce fichier est vide.' }

  const kind: MediaKind = type.startsWith('video/') ? 'video' : 'image'
  const maxBytes = REENCODABLE.has(type) ? Math.max(limits.maxBytes, MAX_SOURCE_IMAGE_BYTES) : limits.maxBytes
  if (file.size > maxBytes) {
    const what = kind === 'video' ? 'Cette vidéo' : type === 'image/gif' ? 'Ce GIF' : 'Cette image'
    return { ok: false, error: `${what} est trop lourde (${formatMiB(maxBytes)} maximum).` }
  }
  return { ok: true, kind, type }
}

export type PreparedImage = { file: File; width: number; height: number }

type DecodedImage = { source: CanvasImageSource; width: number; height: number; release: () => void }

function assertBrowser(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('src/lib/media/upload.ts ne fonctionne que dans le navigateur.')
  }
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      // imageOrientation 'from-image' (défaut) : l'orientation EXIF est appliquée.
      const bitmap = await createImageBitmap(file)
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
    } catch {
      // Repli sur <img> ci-dessous (certains navigateurs refusent certains formats).
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => undefined }
  } catch {
    throw new Error('Impossible de lire cette image. Essaie avec une photo au format JPEG ou PNG.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

async function encode(
  image: DecodedImage,
  maxDimension: number,
  type: string,
  quality: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxDimension / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Ton navigateur ne permet pas de préparer cette image.')
  if (type === 'image/jpeg') {
    // JPEG n'a pas de transparence : fond blanc plutôt que noir.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(image.source, 0, 0, width, height)
  const blob = await canvasToBlob(canvas, type, quality)
  canvas.width = 0
  canvas.height = 0
  if (!blob) throw new Error('Impossible de préparer cette image.')
  return { blob, width, height }
}

/**
 * Prépare une photo avant envoi : plus grand côté ≤ 2048 px (par défaut), orientation
 * appliquée, réencodage canvas qui SUPPRIME les métadonnées EXIF/GPS.
 * - Les GIF sont renvoyés tels quels (animation conservée), avec leurs dimensions.
 * - JPEG → JPEG, PNG → PNG, WebP → WebP (PNG si le navigateur ne sait pas encoder le WebP).
 * - Avec `maxBytes`, si le résultat est trop lourd : nouvel essai en JPEG, plus compressé,
 *   puis plus petit ; erreur en français si c'est encore trop lourd.
 */
export async function prepareImage(
  file: File,
  options: { maxDimension?: number; maxBytes?: number } = {},
): Promise<PreparedImage> {
  assertBrowser()
  const type = mediaType(file)
  const maxDimension = options.maxDimension ?? MAX_IMAGE_DIMENSION

  if (type === 'image/gif') {
    const image = await decodeImage(file)
    image.release()
    return { file, width: image.width, height: image.height }
  }
  if (!REENCODABLE.has(type)) {
    throw new Error('Format d’image non pris en charge. Formats acceptés : JPEG, PNG, WebP ou GIF.')
  }

  const image = await decodeImage(file)
  try {
    let result = await encode(image, maxDimension, type, 0.85)
    if (options.maxBytes !== undefined) {
      const attempts: Array<[number, number]> = [
        [maxDimension, 0.8],
        [Math.round(maxDimension * 0.75), 0.72],
        [Math.round(maxDimension * 0.5), 0.65],
      ]
      for (const [dimension, quality] of attempts) {
        if (result.blob.size <= options.maxBytes) break
        result = await encode(image, dimension, 'image/jpeg', quality)
      }
      if (result.blob.size > options.maxBytes) {
        throw new Error(`Cette image reste trop lourde après réduction (${formatMiB(options.maxBytes)} maximum).`)
      }
    }
    const outputType = result.blob.type || type
    const extension = EXTENSION_BY_TYPE[outputType] ?? 'jpg'
    return {
      file: new File([result.blob], `image.${extension}`, { type: outputType }),
      width: result.width,
      height: result.height,
    }
  } finally {
    image.release()
  }
}

/** Dimensions d'une vidéo (lecture des métadonnées), ou null si illisible dans le délai. */
function readVideoSize(file: File, timeoutMs = 8000): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    let done = false
    const finish = (size: { width: number; height: number } | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      resolve(size)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () =>
      finish(video.videoWidth > 0 && video.videoHeight > 0 ? { width: video.videoWidth, height: video.videoHeight } : null)
    video.onerror = () => finish(null)
    video.src = url
  })
}

export type UploadedMedia = { path: string; kind: MediaKind; width?: number; height?: number }

function uploadErrorMessage(message: string): string {
  const text = message.toLowerCase()
  if (text.includes('payload too large') || text.includes('exceeded the maximum') || text.includes('size')) {
    return 'Ce fichier est trop lourd.'
  }
  if (text.includes('mime') || text.includes('type')) return 'Ce format de fichier n’est pas accepté.'
  if (text.includes('row-level security') || text.includes('unauthorized') || text.includes('403')) {
    return 'Envoi refusé. Vérifie que tu es bien connecté·e (un compte suspendu ne peut plus rien publier).'
  }
  return 'L’envoi du fichier a échoué. Réessaie dans un instant.'
}

/**
 * Valide, prépare (photos) puis envoie un fichier dans `bucket`, au chemin
 * `{uid}/{uuid}.{ext}` exigé par la RLS Storage.
 *
 * @returns { path, kind, width?, height? } — `path` est à enregistrer en base
 *   (post_media.path, messages.media_path, profiles.avatar_path…).
 * @throws Error dont le message (en français) peut être affiché tel quel.
 */
export async function uploadMedia(bucket: MediaBucket, file: File): Promise<UploadedMedia> {
  assertBrowser()
  const validation = validateMedia(file, bucket)
  if (!validation.ok) throw new Error(validation.error)

  const supabase = createClient()
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData.session?.user.id
  if (!userId) throw new Error('Ta session a expiré : reconnecte-toi pour envoyer un fichier.')

  const limits = MEDIA_LIMITS[bucket]
  let body: File = file
  let type = validation.type
  let width: number | undefined
  let height: number | undefined

  if (validation.kind === 'image') {
    const prepared = await prepareImage(file, {
      maxDimension: bucket === 'avatars' ? MAX_AVATAR_DIMENSION : MAX_IMAGE_DIMENSION,
      maxBytes: limits.maxBytes,
    })
    body = prepared.file
    type = mediaType(prepared.file)
    width = prepared.width
    height = prepared.height
  } else {
    const size = await readVideoSize(file)
    width = size?.width
    height = size?.height
  }

  if (!(limits.types as readonly string[]).includes(type)) {
    throw new Error(`Format non pris en charge. Formats acceptés : ${allowedTypesLabel(bucket)}.`)
  }
  if (body.size > limits.maxBytes) {
    throw new Error(`Ce fichier est trop lourd (${formatMiB(limits.maxBytes)} maximum).`)
  }

  const path = `${userId}/${crypto.randomUUID()}.${EXTENSION_BY_TYPE[type]}`
  const { error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType: type,
    cacheControl: '3600',
    upsert: false,
  })
  if (error) throw new Error(uploadErrorMessage(error.message))

  return { path, kind: validation.kind, width, height }
}
