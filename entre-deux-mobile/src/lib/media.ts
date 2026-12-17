/**
 * Photos et vidéos : choix dans la photothèque, préparation, envoi dans Supabase Storage,
 * vérification par le serveur. Même règles que le site (src/lib/media/upload.ts du site,
 * limites dans src/shared/media-limits.ts).
 *
 *   const picked = await pickMedia({ allowVideo: true })          // jusqu'à 4 photos OU 1 vidéo
 *   if (picked.status !== 'picked') return
 *   const uploaded = await uploadMedia('post-media', picked.items) // [{ path, kind, mime, … }]
 *   // puis insert dans post_media avec uploaded[i].path
 *
 * Étapes de `uploadMedia` :
 * 1. Photo : redimensionnée (2048 px au plus, 1024 pour un avatar) et RÉENCODÉE en JPEG.
 *    Vidéo : envoyée telle quelle (50 Mo au plus), comme sur le site.
 * 2. Envoi dans `{uid}/{uuid}.{ext}` (seul dossier autorisé par la RLS Storage), avec le bon
 *    `contentType`, sans écraser (`upsert: false`).
 * 3. `api.verifyMedia` : le serveur vérifie le type réel et inscrit les fichiers au registre ;
 *    la base refuse de rattacher un fichier non vérifié (docs/API_V1.md §2 et §5 du site).
 * 4. En cas d'échec à n'importe quelle étape, les fichiers déjà envoyés sont supprimés.
 *
 * Confidentialité (EXIF, position GPS) : sur iOS, expo-image-manipulator réencode l'image à
 * partir de ses pixels (`UIImage.jpegData(compressionQuality:)`, voir
 * node_modules/expo-image-manipulator/ios/ImageManipulatorUtils.swift) : les métadonnées du
 * fichier d'origine, dont la position, ne sont pas recopiées. Constat tiré du code source, à
 * confirmer sur un iPhone (docs/TESTING.md). Les vidéos gardent leurs métadonnées (comme sur le
 * site) : point signalé dans docs/TESTING.md.
 */
import { File } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'
import { humanizeError } from '@/shared/errors'
import {
  MAX_AVATAR_DIMENSION,
  MAX_IMAGE_DIMENSION,
  MEDIA_LIMITS,
  type MediaBucket,
  type MediaKind,
} from '@/shared/media-limits'
import { LIMITS } from '@/shared/config/policy'
import { randomUUID } from 'expo-crypto'
import { ApiError, api, type VerifiedMedia } from './api'
import { supabase } from './supabase'

/* ---------- Règles pures (testées) ---------- */

export const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
}

/** Format exigé par le serveur (PATH_RE de src/lib/media/verify.ts du site). */
export const MEDIA_PATH_PATTERN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/i

/** Extension de fichier pour un type MIME accepté, ou null. */
export function extensionForMime(mime: string): string | null {
  return EXTENSION_BY_MIME[mime.toLowerCase()] ?? null
}

/** Type MIME déduit de l'extension d'une URI ou d'un nom de fichier, ou null. */
export function mimeFromName(name: string): string | null {
  const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(name)
  return match ? (MIME_BY_EXTENSION[match[1].toLowerCase()] ?? null) : null
}

/** Chemin Storage `{uid}/{uuid}.{ext}` (lève une erreur si un morceau est invalide). */
export function buildMediaPath(userId: string, fileId: string, mime: string): string {
  const extension = extensionForMime(mime)
  if (!extension) throw new MediaError('Ce format de fichier n’est pas accepté.')
  const path = `${userId.toLowerCase()}/${fileId.toLowerCase()}.${extension}`
  if (!MEDIA_PATH_PATTERN.test(path)) throw new MediaError('L’envoi du fichier a échoué. Réessaie dans un instant.')
  return path
}

/** Vrai si `path` est un fichier du dossier de `userId`. */
export function isOwnMediaPath(path: string, userId: string): boolean {
  const match = MEDIA_PATH_PATTERN.exec(path)
  return match !== null && match[1].toLowerCase() === userId.toLowerCase()
}

/** Nombre maximal de fichiers par envoi selon le bucket (docs/API_V1.md §2). */
export function maxFilesFor(bucket: MediaBucket): number {
  return bucket === 'post-media' ? LIMITS.postMedia : 1
}

export function formatMegabytes(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} Mo`
}

/**
 * Vérifie une sélection avant tout envoi : nombre de fichiers, vidéo seule, vidéo autorisée
 * dans ce bucket, poids d'une vidéo. Renvoie un message français, ou null si tout va bien.
 */
export function validateSelection(items: Pick<PickedMedia, 'kind' | 'fileSize' | 'mimeType'>[], bucket: MediaBucket): string | null {
  if (items.length === 0) return 'Choisis au moins une photo.'
  const max = maxFilesFor(bucket)
  const videos = items.filter((item) => item.kind === 'video')
  if (videos.length > 0) {
    if (!MEDIA_LIMITS[bucket].types.some((type) => type.startsWith('video/'))) return 'Ici, tu peux envoyer seulement des photos.'
    if (items.length > 1) return 'Une vidéo se publie seule : choisis une vidéo OU jusqu’à 4 photos.'
    const video = videos[0]
    if (video.mimeType && !(MEDIA_LIMITS[bucket].types as readonly string[]).includes(video.mimeType)) {
      return 'Ce format de vidéo n’est pas accepté (MP4 ou MOV).'
    }
    if (video.fileSize && video.fileSize > MEDIA_LIMITS[bucket].maxBytes) {
      return `Cette vidéo est trop lourde (${formatMegabytes(MEDIA_LIMITS[bucket].maxBytes)} maximum).`
    }
  }
  if (items.length > max) return max === 1 ? 'Choisis une seule photo.' : `${max} photos au maximum.`
  return null
}

/* ---------- Choix dans la photothèque ---------- */

export class MediaError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MediaError'
  }
}

export type PickedMedia = {
  uri: string
  kind: MediaKind
  mimeType: string | null
  fileSize: number | null
  width: number
  height: number
  /** Durée d'une vidéo en millisecondes. */
  duration: number | null
}

export type PickResult =
  | { status: 'picked'; items: PickedMedia[] }
  | { status: 'cancelled' }
  | { status: 'error'; message: string }

export type PickOptions = {
  /** Autoriser une vidéo (seule). Défaut : non. */
  allowVideo?: boolean
  /** Nombre maximal de photos (défaut : 4, limite du site). */
  maxImages?: number
  /** Recadrage carré (avatar) : une seule photo. */
  square?: boolean
}

function toPicked(asset: ImagePicker.ImagePickerAsset): PickedMedia | null {
  const kind: MediaKind | null =
    asset.type === 'video' ? 'video' : asset.type === 'image' || asset.type === 'livePhoto' ? 'image' : null
  const guessed = asset.mimeType ?? mimeFromName(asset.fileName ?? asset.uri)
  const resolvedKind = kind ?? (guessed?.startsWith('video/') ? 'video' : guessed?.startsWith('image/') ? 'image' : null)
  if (!resolvedKind) return null
  return {
    uri: asset.uri,
    kind: resolvedKind,
    mimeType: guessed,
    fileSize: asset.fileSize ?? null,
    width: asset.width,
    height: asset.height,
    duration: asset.duration ?? null,
  }
}

/**
 * Ouvre la photothèque (sélecteur système : pas besoin d'autorisation d'accès à toutes les
 * photos). Jusqu'à `maxImages` photos, ou une vidéo seule si `allowVideo`.
 */
export async function pickMedia(options: PickOptions = {}): Promise<PickResult> {
  const maxImages = options.square ? 1 : (options.maxImages ?? LIMITS.postMedia)
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: options.allowVideo ? ['images', 'videos'] : ['images'],
      allowsMultipleSelection: maxImages > 1,
      selectionLimit: maxImages,
      orderedSelection: true,
      allowsEditing: Boolean(options.square),
      aspect: options.square ? [1, 1] : undefined,
      quality: 1,
      exif: false,
      // Format le plus compatible (HEIC → JPEG, HEVC → H.264) pour que tout le monde puisse lire.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    })
    if (result.canceled) return { status: 'cancelled' }
    const items = result.assets.map(toPicked)
    if (items.some((item) => item === null)) {
      return { status: 'error', message: 'Ce format de fichier n’est pas accepté.' }
    }
    return { status: 'picked', items: items as PickedMedia[] }
  } catch {
    return { status: 'error', message: 'Impossible d’ouvrir tes photos. Réessaie dans un instant.' }
  }
}

/* ---------- Préparation ---------- */

export type PreparedMedia = {
  uri: string
  kind: MediaKind
  mime: string
  size: number
  width?: number
  height?: number
}

async function fileSize(uri: string): Promise<number | null> {
  if (Platform.OS === 'web') return null
  try {
    return new File(uri).size ?? null
  } catch {
    return null
  }
}

async function readBytes(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === 'web') return (await fetch(uri)).arrayBuffer()
  return new File(uri).arrayBuffer()
}

/** Réencode une photo en JPEG (métadonnées retirées), plus grand côté ≤ `maxDimension`. */
async function prepareImage(item: PickedMedia, bucket: MediaBucket): Promise<PreparedMedia> {
  const maxDimension = bucket === 'avatars' ? MAX_AVATAR_DIMENSION : MAX_IMAGE_DIMENSION
  const maxBytes = MEDIA_LIMITS[bucket].maxBytes
  const longest = Math.max(item.width, item.height)
  const context = ImageManipulator.manipulate(item.uri)
  if (longest > maxDimension) {
    context.resize(item.width >= item.height ? { width: maxDimension } : { height: maxDimension })
  }
  const image = await context.renderAsync()
  for (const compress of [0.82, 0.65, 0.5]) {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress })
    const size = (await fileSize(saved.uri)) ?? 0
    if (size <= maxBytes) {
      return { uri: saved.uri, kind: 'image', mime: 'image/jpeg', size, width: saved.width, height: saved.height }
    }
  }
  throw new MediaError(`Cette photo est trop lourde (${formatMegabytes(maxBytes)} maximum).`)
}

async function prepareVideo(item: PickedMedia, bucket: MediaBucket): Promise<PreparedMedia> {
  const limits = MEDIA_LIMITS[bucket]
  const mime = item.mimeType ?? mimeFromName(item.uri) ?? ''
  if (!(limits.types as readonly string[]).includes(mime)) {
    throw new MediaError('Ce format de vidéo n’est pas accepté (MP4 ou MOV).')
  }
  const size = item.fileSize ?? (await fileSize(item.uri)) ?? 0
  if (size > limits.maxBytes) throw new MediaError(`Cette vidéo est trop lourde (${formatMegabytes(limits.maxBytes)} maximum).`)
  return {
    uri: item.uri,
    kind: 'video',
    mime,
    size,
    width: item.width || undefined,
    height: item.height || undefined,
  }
}

export function prepareMedia(item: PickedMedia, bucket: MediaBucket): Promise<PreparedMedia> {
  return item.kind === 'image' ? prepareImage(item, bucket) : prepareVideo(item, bucket)
}

/* ---------- Envoi ---------- */

export type UploadedMedia = VerifiedMedia & { width?: number; height?: number }

function uploadErrorMessage(error: { message?: string; statusCode?: string | number }): string {
  const text = (error.message ?? '').toLowerCase()
  if (text.includes('payload too large') || text.includes('exceeded the maximum') || text.includes('size')) {
    return 'Ce fichier est trop lourd.'
  }
  if (text.includes('mime') || text.includes('type')) return 'Ce format de fichier n’est pas accepté.'
  if (text.includes('row-level security') || text.includes('unauthorized') || String(error.statusCode) === '403') {
    return 'Envoi refusé. Vérifie que tu es bien connecté·e (un compte suspendu ne peut plus rien publier).'
  }
  return 'L’envoi du fichier a échoué. Réessaie dans un instant.'
}

/** Supprime des fichiers envoyés mais finalement pas utilisés (brouillon abandonné). Best effort. */
export async function removeUploadedMedia(bucket: MediaBucket, paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await supabase.storage
    .from(bucket)
    .remove(paths)
    .catch(() => null)
}

/**
 * Prépare, envoie puis fait vérifier `items` dans `bucket`. Renvoie les chemins à enregistrer
 * en base (post_media.path, messages.media_path, profiles.avatar_path…), dans l'ordre choisi.
 * @throws MediaError dont le message (français) s'affiche tel quel.
 */
export async function uploadMedia(bucket: MediaBucket, items: PickedMedia[]): Promise<UploadedMedia[]> {
  const invalid = validateSelection(items, bucket)
  if (invalid) throw new MediaError(invalid)

  const { data } = await supabase.auth.getSession()
  const userId = data.session?.user.id
  if (!userId) throw new MediaError('Ta session a expiré : reconnecte-toi pour envoyer un fichier.')

  const uploaded: string[] = []
  try {
    const prepared: (PreparedMedia & { path: string })[] = []
    for (const item of items) {
      const ready = await prepareMedia(item, bucket)
      const path = buildMediaPath(userId, randomUUID(), ready.mime)
      const { error } = await supabase.storage.from(bucket).upload(path, await readBytes(ready.uri), {
        contentType: ready.mime,
        cacheControl: '3600',
        upsert: false,
      })
      if (error) throw new MediaError(uploadErrorMessage(error))
      uploaded.push(path)
      prepared.push({ ...ready, path })
    }

    const verified = await api.verifyMedia({
      bucket,
      paths: prepared.map((item) => item.path),
      expected: prepared.map((item) => item.kind),
    })
    return prepared.map((item) => {
      const match = verified.find((media) => media.path === item.path)
      return {
        path: item.path,
        kind: match?.kind ?? item.kind,
        mime: match?.mime ?? item.mime,
        width: item.width,
        height: item.height,
      }
    })
  } catch (error) {
    await removeUploadedMedia(bucket, uploaded)
    if (error instanceof MediaError) throw error
    if (error instanceof ApiError) throw new MediaError(error.message)
    throw new MediaError(humanizeError(error))
  }
}
