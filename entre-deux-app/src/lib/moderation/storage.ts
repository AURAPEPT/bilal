import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import type { ModeratorContext } from './guard'
import type { MediaBucket, MediaRef } from './snapshot'

/*
 * Fichiers des contenus modérés (client service_role) — UNIQUEMENT après la garde modérateur :
 * chaque fonction exige le ModeratorContext produit par getModeratorContext()/requireModerator().
 *
 * - URL signées courtes pour afficher les médias d'une copie de contenu ;
 * - suppression des fichiers d'un contenu retiré (le trigger de décision ne touche pas au Storage) ;
 * - copie préalable dans le bucket privé `moderation-evidence` (injonction de retrait, règlement
 *   (UE) 2021/784 art. 6 : conservation 6 mois), avant suppression des originaux.
 */

/** Bucket de preuves (privé, service_role seulement ; créé par BACKEND). */
export const EVIDENCE_BUCKET = 'moderation-evidence'

/** Validité des URL signées affichées dans /admin (secondes). */
const MODERATION_URL_TTL = 30 * 60

const PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/i

function validRefs(refs: readonly MediaRef[]): MediaRef[] {
  const seen = new Set<string>()
  const out: MediaRef[] = []
  for (const ref of refs) {
    const key = `${ref.bucket}:${ref.path}`
    if (!PATH_PATTERN.test(ref.path) || seen.has(key)) continue
    seen.add(key)
    out.push(ref)
  }
  return out
}

function groupByBucket(refs: readonly MediaRef[]): Map<MediaBucket, string[]> {
  const map = new Map<MediaBucket, string[]>()
  for (const ref of refs) map.set(ref.bucket, [...(map.get(ref.bucket) ?? []), ref.path])
  return map
}

/** URL d'affichage des médias (clé : « bucket:chemin »). Avatars : URL publique ; autres : URL signées. */
export async function signModerationMedia(_context: ModeratorContext, refs: readonly MediaRef[]): Promise<Record<string, string>> {
  const list = validRefs(refs)
  if (list.length === 0) return {}
  const admin = createAdminClient()
  const urls: Record<string, string> = {}
  for (const [bucket, paths] of groupByBucket(list)) {
    if (bucket === 'avatars') {
      for (const path of paths) urls[`avatars:${path}`] = admin.storage.from('avatars').getPublicUrl(path).data.publicUrl
      continue
    }
    const { data, error } = await admin.storage.from(bucket).createSignedUrls(paths, MODERATION_URL_TTL)
    if (error || !data) {
      console.error(`[moderation] URL signées impossibles (${bucket})`)
      continue
    }
    for (const item of data) {
      if (item.path && item.signedUrl && !item.error) urls[`${bucket}:${item.path}`] = item.signedUrl
    }
  }
  return urls
}

/** Supprime les fichiers d'un contenu retiré. Renvoie le nombre de fichiers non supprimés. */
export async function removeContentFiles(_context: ModeratorContext, refs: readonly MediaRef[]): Promise<{ failed: number }> {
  const list = validRefs(refs)
  if (list.length === 0) return { failed: 0 }
  const admin = createAdminClient()
  let failed = 0
  for (const [bucket, paths] of groupByBucket(list)) {
    const { error } = await admin.storage.from(bucket).remove(paths)
    if (error) {
      console.error(`[moderation] suppression de fichiers impossible (${bucket})`)
      failed += paths.length
    }
  }
  return { failed }
}

/**
 * Copie les fichiers dans `moderation-evidence/{dossier}/{bucket}/{chemin}` (preuves), puis
 * supprime les originaux SEULEMENT s'ils ont tous été copiés. Si la copie échoue (bucket absent…),
 * les originaux restent en place (plus rattachés à aucun contenu, donc illisibles par les membres
 * autres que leur auteur) : à traiter à la main.
 */
export async function preserveThenRemoveFiles(
  context: ModeratorContext,
  refs: readonly MediaRef[],
  folder: string,
): Promise<{ copied: number; failed: number; originalsKept: boolean }> {
  const list = validRefs(refs)
  if (list.length === 0) return { copied: 0, failed: 0, originalsKept: false }
  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'sans-reference'
  const admin = createAdminClient()
  let copied = 0
  let failed = 0
  for (const ref of list) {
    const { error } = await admin.storage
      .from(ref.bucket)
      .copy(ref.path, `${safeFolder}/${ref.bucket}/${ref.path}`, { destinationBucket: EVIDENCE_BUCKET })
    if (error) failed += 1
    else copied += 1
  }
  if (failed > 0) {
    console.error(`[moderation] copie de preuves incomplète (${failed} fichier(s)) : originaux conservés`)
    return { copied, failed, originalsKept: true }
  }
  const removal = await removeContentFiles(context, list)
  return { copied, failed: removal.failed, originalsKept: removal.failed > 0 }
}

/** Médias de tous les posts d'un groupe + avatar du groupe (à lire AVANT de supprimer le groupe). */
export async function communityMediaRefs(_context: ModeratorContext, communityId: string): Promise<MediaRef[]> {
  const admin = createAdminClient()
  const refs: MediaRef[] = []
  const { data: community } = await admin.from('communities').select('avatar_path').eq('id', communityId).maybeSingle()
  if (community?.avatar_path) refs.push({ bucket: 'avatars', path: community.avatar_path, kind: 'image' })
  const { data: media } = await admin
    .from('post_media')
    .select('path, kind, posts!inner(community_id)')
    .eq('posts.community_id', communityId)
    .limit(5000)
  for (const item of media ?? []) refs.push({ bucket: 'post-media', path: item.path, kind: item.kind })
  return refs
}
