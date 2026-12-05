import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Vérification du contenu réel des fichiers envoyés (défense en profondeur).
 *
 * Supabase Storage se fie au type MIME déclaré par le navigateur : un fichier HTML
 * envoyé en se déclarant `image/png` est accepté. Avant de référencer un média
 * (post, message, avatar), les Server Actions appellent `verifyUploadedMedia` qui lit
 * les premiers octets du fichier et vérifie sa signature. En cas d'échec, le fichier
 * est supprimé et l'action doit être refusée.
 *
 * Le client admin n'est utilisé qu'après validation stricte du chemin : il doit se
 * trouver dans le dossier de l'utilisateur authentifié (`{uid}/{uuid}.{ext}`).
 */

export type MediaBucket = 'avatars' | 'post-media' | 'message-media'
export type MediaKind = 'image' | 'video'
export type SniffedMedia = { kind: MediaKind; mime: string }

const SNIFF_BYTES = 32

const PATH_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/i

/** Types acceptés par bucket (identiques aux `allowed_mime_types` des buckets). */
const ACCEPTED: Record<MediaBucket, readonly string[]> = {
  avatars: ['image/jpeg', 'image/png', 'image/webp'],
  'post-media': ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'],
  'message-media': ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
}

/** Marques « ftyp » de conteneurs vidéo ISO BMFF acceptées (HEIC/AVIF sont refusés : ce sont des images non prises en charge). */
const VIDEO_BRANDS = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'M4VP', 'mmp4', 'dash', 'MSNV', '3gp4', '3gp5', '3gp6', '3g2a'])
/** Atomes QuickTime anciens pouvant ouvrir un fichier .mov sans boîte ftyp. */
const QUICKTIME_ATOMS = new Set(['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'])

function ascii(bytes: Uint8Array, start: number, text: string): boolean {
  if (bytes.length < start + text.length) return false
  for (let i = 0; i < text.length; i++) {
    if (bytes[start + i] !== text.charCodeAt(i)) return false
  }
  return true
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return ''
  return String.fromCharCode(...bytes.subarray(start, start + length))
}

/** Identifie le type réel d'un fichier à partir de ses premiers octets, ou `null` si inconnu. */
export function sniffMedia(bytes: Uint8Array): SniffedMedia | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg' }
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length >= png.length && png.every((value, i) => bytes[i] === value)) {
    return { kind: 'image', mime: 'image/png' }
  }
  if (ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a')) {
    return { kind: 'image', mime: 'image/gif' }
  }
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    return { kind: 'image', mime: 'image/webp' }
  }
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: 'video', mime: 'video/webm' }
  }
  const box = readAscii(bytes, 4, 4)
  if (box === 'ftyp') {
    const brand = readAscii(bytes, 8, 4)
    if (brand === 'qt  ') return { kind: 'video', mime: 'video/quicktime' }
    if (VIDEO_BRANDS.has(brand)) return { kind: 'video', mime: 'video/mp4' }
    return null
  }
  if (QUICKTIME_ATOMS.has(box)) {
    return { kind: 'video', mime: 'video/quicktime' }
  }
  return null
}

/** Vrai si le chemin est bien `{userId}/{uuid}.{ext}` (aucun « .. », aucun sous-dossier). */
export function isOwnMediaPath(path: string, userId: string): boolean {
  const match = PATH_RE.exec(path)
  return match !== null && match[1].toLowerCase() === userId.toLowerCase()
}

async function readFirstBytes(url: string): Promise<Uint8Array | null> {
  // `signal` : exclut la requête de la déduplication de fetch par Next (Server Actions,
  // rendu), qui duplique le corps avec tee() ; annuler une branche attend alors l'autre,
  // jamais lue : `reader.cancel()` restait bloqué et la publication avec photo ne finissait pas.
  const controller = new AbortController()
  const response = await fetch(url, {
    headers: { Range: `bytes=0-${SNIFF_BYTES - 1}` },
    cache: 'no-store',
    redirect: 'error',
    signal: controller.signal,
  })
  if (!response.ok || !response.body) return null
  // Même si le serveur ignore l'en-tête Range, on ne lit que le début du flux.
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (total < SNIFF_BYTES) {
      const { done, value } = await reader.read()
      if (done || !value) break
      chunks.push(value)
      total += value.length
    }
  } finally {
    // Interrompt le téléchargement du reste du fichier (jusqu'à 50 Mo pour une vidéo).
    controller.abort()
    reader.cancel().catch(() => undefined)
  }
  const out = new Uint8Array(Math.min(total, SNIFF_BYTES))
  let offset = 0
  for (const chunk of chunks) {
    const slice = chunk.subarray(0, out.length - offset)
    out.set(slice, offset)
    offset += slice.length
    if (offset >= out.length) break
  }
  return out
}

/**
 * Vérifie qu'un fichier déjà envoyé appartient à l'utilisateur et que son contenu réel
 * correspond à un type autorisé pour ce bucket (et au `expected` demandé).
 * Si la vérification échoue, le fichier est supprimé.
 */
export async function verifyUploadedMedia(
  bucket: MediaBucket,
  path: string,
  userId: string,
  expected?: MediaKind | readonly MediaKind[],
): Promise<{ ok: true; media: SniffedMedia } | { ok: false; error: string }> {
  if (!isOwnMediaPath(path, userId)) {
    return { ok: false, error: 'Fichier invalide.' }
  }
  const admin = createAdminClient()
  const storage = admin.storage.from(bucket)

  let bytes: Uint8Array | null = null
  try {
    const { data, error } = await storage.createSignedUrl(path, 60)
    if (!error && data?.signedUrl) bytes = await readFirstBytes(data.signedUrl)
  } catch {
    bytes = null
  }

  const sniffed = bytes ? sniffMedia(bytes) : null
  const allowedKinds = expected === undefined ? null : Array.isArray(expected) ? expected : [expected]
  const accepted =
    sniffed !== null &&
    ACCEPTED[bucket].includes(sniffed.mime) &&
    (allowedKinds === null || allowedKinds.includes(sniffed.kind))

  if (!accepted) {
    await storage.remove([path]).catch(() => undefined)
    return {
      ok: false,
      error: sniffed === null && bytes === null ? 'Fichier introuvable, renvoie-le.' : 'Ce fichier n’est pas une image ou une vidéo valide.',
    }
  }
  return { ok: true, media: sniffed }
}

/** Vérifie plusieurs fichiers ; au premier échec, supprime aussi tous les autres. */
export async function verifyUploadedMediaList(
  bucket: MediaBucket,
  paths: readonly string[],
  userId: string,
  expected?: MediaKind | readonly MediaKind[],
): Promise<{ ok: true; media: SniffedMedia[] } | { ok: false; error: string }> {
  const results = await Promise.all(paths.map((path) => verifyUploadedMedia(bucket, path, userId, expected)))
  const failure = results.find((result) => !result.ok)
  if (failure && !failure.ok) {
    const others = paths.filter((_, i) => results[i].ok)
    if (others.length > 0) {
      await createAdminClient().storage.from(bucket).remove(others).catch(() => undefined)
    }
    return { ok: false, error: failure.error }
  }
  return { ok: true, media: results.map((result) => (result as { ok: true; media: SniffedMedia }).media) }
}
