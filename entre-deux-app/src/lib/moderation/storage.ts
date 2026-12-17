import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import type { Json } from '@/lib/database.types'
import type { ModeratorContext } from './guard'
import type { MediaBucket, MediaRef } from './snapshot'

/*
 * Fichiers des contenus modérés (client service_role) — UNIQUEMENT après la garde modérateur :
 * chaque fonction exige le ModeratorContext produit par getModeratorContext()/requireModerator().
 *
 * - URL signées courtes pour afficher les médias d'une copie de contenu ;
 * - suppression des fichiers d'un contenu retiré (le trigger de décision ne touche pas au Storage) ;
 * - preuves (public.moderation_evidence + bucket privé `moderation-evidence`) : injonction de
 *   retrait (règlement (UE) 2021/784 art. 6 : conservation 6 mois) ou décision gelée.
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

export type EvidenceInput = {
  /** Décision de retrait à laquelle la preuve se rattache. */
  actionId: string
  /** Référence de l'injonction de retrait (règlement 2021/784), sinon null (gel d'une décision). */
  orderReference: string | null
  /** Copie du contenu au moment du retrait (content_snapshot de la décision). */
  content: Json
  legalHold: boolean
}

/** Nombre maximal de chemins par ligne de public.moderation_evidence (contrainte en base). */
const EVIDENCE_PATHS_PER_ROW = 20

/**
 * Preuves (table public.moderation_evidence + bucket privé moderation-evidence, service_role
 * seulement ; conservation 6 mois par défaut, art. 6 du règlement 2021/784, ou gel) :
 * copie chaque fichier en « {id de la preuve}/{uuid}.{ext} », enregistre la ligne (sinon la
 * copie serait purgée comme orpheline), puis supprime les originaux SEULEMENT si tout a réussi.
 * En cas d'échec, les originaux restent en place (plus rattachés à aucun contenu publié) :
 * à traiter à la main.
 */
export async function preserveThenRemoveFiles(
  context: ModeratorContext,
  refs: readonly MediaRef[],
  evidence: EvidenceInput,
): Promise<{ copied: number; failed: number; originalsKept: boolean; recorded: boolean }> {
  const list = validRefs(refs)
  const admin = createAdminClient()
  const chunks: MediaRef[][] = []
  for (let i = 0; i < list.length; i += EVIDENCE_PATHS_PER_ROW) chunks.push(list.slice(i, i + EVIDENCE_PATHS_PER_ROW))
  if (chunks.length === 0) chunks.push([])

  let copied = 0
  let failed = 0
  let recorded = true
  for (const chunk of chunks) {
    const evidenceId = crypto.randomUUID()
    const files: { bucket: MediaBucket; path: string; evidence_path: string }[] = []
    for (const ref of chunk) {
      const target = `${evidenceId}/${ref.path.split('/').pop() ?? ref.path}`
      const { error } = await admin.storage.from(ref.bucket).copy(ref.path, target, { destinationBucket: EVIDENCE_BUCKET })
      if (error) failed += 1
      else {
        copied += 1
        files.push({ bucket: ref.bucket, path: ref.path, evidence_path: target })
      }
    }
    const { error } = await admin.from('moderation_evidence').insert({
      id: evidenceId,
      moderation_action_id: evidence.actionId,
      removal_order_reference: evidence.orderReference,
      content: { snapshot: evidence.content, files },
      storage_paths: files.map((file) => file.evidence_path),
      legal_hold: evidence.legalHold,
    })
    if (error) recorded = false
  }

  if (failed > 0 || !recorded) {
    console.error(`[moderation] preuves incomplètes (${failed} copie(s) en échec, ligne enregistrée : ${recorded}) : originaux conservés`)
    return { copied, failed, originalsKept: list.length > 0, recorded }
  }
  if (list.length === 0) return { copied: 0, failed: 0, originalsKept: false, recorded }
  const removal = await removeContentFiles(context, list)
  return { copied, failed: removal.failed, originalsKept: removal.failed > 0, recorded }
}

/** Gel / dégel des preuves rattachées à une décision (suivi du gel de la décision). */
export async function setEvidenceLegalHold(_context: ModeratorContext, actionId: string, legalHold: boolean): Promise<boolean> {
  const { error } = await createAdminClient().from('moderation_evidence').update({ legal_hold: legalHold }).eq('moderation_action_id', actionId)
  return !error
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
