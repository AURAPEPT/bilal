import 'server-only'

import { GENERIC_ERROR_MESSAGE, errorCode } from '@/lib/errors'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Vérification du contenu réel des fichiers envoyés, puis inscription au registre des
 * médias vérifiés (`private.verified_media`, migration 8).
 *
 * Supabase Storage se fie au type MIME déclaré par le client : un fichier HTML envoyé
 * en se déclarant `image/png` est accepté. Avant de référencer un média (post, message,
 * avatar, groupe), le site (Server Actions) et l'appli (POST /api/v1/media/verify)
 * appellent ce module, qui :
 *   1. contrôle le chemin (dossier de l'utilisateur, `{uid}/{uuid}.{ext}`) ;
 *   2. appelle `begin_media_verification` : limite de 120 fichiers par heure et par membre,
 *      et empreinte (id + version) de chaque fichier AVANT lecture ;
 *   3. lit les premiers octets et vérifie la signature ;
 *   4. inscrit les fichiers valides avec `register_verified_media`, qui refuse un fichier
 *      remplacé entre-temps (empreinte différente).
 * En base, un trigger refuse de rattacher un fichier non inscrit (pour un membre), et un
 * fichier inscrit ne peut plus être remplacé. En cas d'échec, les fichiers sont supprimés
 * (sauf limite de débit ou panne : ils restent, et sont purgés au bout de 24 h s'ils ne
 * sont jamais rattachés).
 *
 * Le client admin n'est utilisé qu'après validation stricte du chemin.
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

/** Dossier (identifiant du propriétaire, en minuscules) d'un chemin `{uid}/{uuid}.{ext}`, ou `null` s'il est mal formé. */
export function mediaPathOwner(path: string): string | null {
  const match = PATH_RE.exec(path)
  return match ? match[1].toLowerCase() : null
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

export type VerifyErrorCode = 'invalid_media' | 'rate_limited' | 'server_error' | 'unavailable'
export type VerifyFailure = { ok: false; error: string; code: VerifyErrorCode }
export type VerifyItem = { path: string; expected?: MediaKind | readonly MediaKind[] }

const MAX_FILES = 4

const MESSAGES = {
  invalidPath: 'Fichier invalide.',
  missing: 'Fichier introuvable, renvoie-le.',
  invalidContent: 'Ce fichier n’est pas une image ou une vidéo valide.',
  changed: 'Ce fichier a changé pendant la vérification. Renvoie-le.',
  unavailable: 'L’envoi de fichiers est momentanément indisponible. Réessaie plus tard.',
  // Limite horaire (120 fichiers) : « dans une minute » serait faux.
  rateLimited: 'Tu as envoyé beaucoup de fichiers d’un coup. Réessaie un peu plus tard.',
} as const

function failure(code: VerifyErrorCode, error: string): VerifyFailure {
  return { ok: false, code, error }
}

function kindsOf(expected: VerifyItem['expected']): readonly MediaKind[] | null {
  if (expected === undefined) return null
  return Array.isArray(expected) ? expected : [expected as MediaKind]
}

type Fingerprint = { object_id: string; object_version: string | null }

/**
 * Vérifie puis inscrit au registre 1 à 4 fichiers d'un même bucket, tous dans le dossier de
 * `userId`. Tout ou rien : au premier fichier invalide, tous les fichiers sont supprimés.
 */
export async function verifyAndRegisterMedia(
  bucket: MediaBucket,
  items: readonly VerifyItem[],
  userId: string,
): Promise<{ ok: true; media: SniffedMedia[] } | VerifyFailure> {
  const paths = items.map((item) => item.path)
  if (
    items.length === 0 ||
    items.length > MAX_FILES ||
    new Set(paths).size !== paths.length ||
    !paths.every((path) => isOwnMediaPath(path, userId))
  ) {
    // Jamais de suppression ici : le chemin peut désigner le fichier de quelqu'un d'autre.
    return failure('invalid_media', MESSAGES.invalidPath)
  }

  let admin: ReturnType<typeof createAdminClient>
  try {
    admin = createAdminClient()
  } catch {
    return failure('unavailable', MESSAGES.unavailable)
  }
  const storage = admin.storage.from(bucket)
  const removeAll = () => storage.remove(paths).then(() => undefined, () => undefined)

  // 1. Limite de débit et empreintes (avant toute lecture).
  const begin = await admin.rpc('begin_media_verification', { p_owner: userId, p_bucket: bucket, p_names: paths })
  if (begin.error) {
    const code = errorCode(begin.error)
    if (code === 'rate_limited') return failure('rate_limited', MESSAGES.rateLimited)
    if (code === 'invalid_media') {
      await removeAll()
      return failure('invalid_media', MESSAGES.invalidPath)
    }
    return failure('server_error', GENERIC_ERROR_MESSAGE)
  }
  const fingerprints = new Map<string, Fingerprint>(
    (begin.data ?? []).map((row) => [row.object_name, { object_id: row.object_id, object_version: row.object_version }]),
  )

  // 2. Lecture des premiers octets et signature.
  const results = await Promise.all(
    items.map(async (item): Promise<SniffedMedia | VerifyFailure> => {
      if (!fingerprints.has(item.path)) return failure('invalid_media', MESSAGES.missing)
      let bytes: Uint8Array | null = null
      try {
        const { data, error } = await storage.createSignedUrl(item.path, 60)
        if (!error && data?.signedUrl) bytes = await readFirstBytes(data.signedUrl)
      } catch {
        bytes = null
      }
      const sniffed = bytes ? sniffMedia(bytes) : null
      const allowedKinds = kindsOf(item.expected)
      const accepted =
        sniffed !== null &&
        ACCEPTED[bucket].includes(sniffed.mime) &&
        (allowedKinds === null || allowedKinds.includes(sniffed.kind))
      if (!accepted) {
        return failure('invalid_media', sniffed === null && bytes === null ? MESSAGES.missing : MESSAGES.invalidContent)
      }
      return sniffed
    }),
  )
  const failed = results.find((result): result is VerifyFailure => 'ok' in result)
  if (failed) {
    await removeAll()
    return failed
  }
  const media = results as SniffedMedia[]

  // 3. Inscription au registre (refusée si un fichier a changé depuis l'étape 1).
  const register = await admin.rpc('register_verified_media', {
    p_owner: userId,
    p_bucket: bucket,
    p_items: items.map((item, i) => ({
      name: item.path,
      kind: media[i].kind,
      mime: media[i].mime,
      ...fingerprints.get(item.path)!,
    })),
  })
  if (register.error) {
    if (errorCode(register.error) === 'invalid_media') {
      await removeAll()
      return failure('invalid_media', MESSAGES.changed)
    }
    return failure('server_error', GENERIC_ERROR_MESSAGE)
  }
  return { ok: true, media }
}

/**
 * Vérifie qu'un fichier déjà envoyé appartient à l'utilisateur, que son contenu réel
 * correspond à un type autorisé pour ce bucket (et au `expected` demandé), puis l'inscrit
 * au registre. Si la vérification échoue, le fichier est supprimé.
 */
export async function verifyUploadedMedia(
  bucket: MediaBucket,
  path: string,
  userId: string,
  expected?: MediaKind | readonly MediaKind[],
): Promise<{ ok: true; media: SniffedMedia } | VerifyFailure> {
  const result = await verifyAndRegisterMedia(bucket, [{ path, expected }], userId)
  return result.ok ? { ok: true, media: result.media[0] } : result
}

/** Vérifie plusieurs fichiers (même `expected` pour tous) ; au premier échec, tous sont supprimés. */
export async function verifyUploadedMediaList(
  bucket: MediaBucket,
  paths: readonly string[],
  userId: string,
  expected?: MediaKind | readonly MediaKind[],
): Promise<{ ok: true; media: SniffedMedia[] } | VerifyFailure> {
  return verifyAndRegisterMedia(bucket, paths.map((path) => ({ path, expected })), userId)
}
