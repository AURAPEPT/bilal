import 'server-only'

import { createClient } from '@/lib/supabase/server'

/** Buckets privés : lecture uniquement par URL signée. */
export type PrivateMediaBucket = 'post-media' | 'message-media'

/** Durée de validité des URL signées (secondes) : 1 h. */
export const SIGNED_URL_TTL_SECONDS = 60 * 60

/**
 * URL signées (1 h) pour des fichiers d'un bucket privé, générées avec la session de
 * l'utilisateur : la RLS Storage s'applique (post visible, membre de la conversation…).
 * Un chemin non autorisé ou inexistant est simplement absent du résultat.
 *
 * @returns un objet { [chemin]: url signée }
 * @example
 *   const urls = await signPaths('post-media', media.map((m) => m.path))
 *   <img src={urls[m.path]} … />  // prévoir l'absence (fichier supprimé, accès refusé)
 */
export async function signPaths(
  bucket: PrivateMediaBucket,
  paths: readonly (string | null | undefined)[],
): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => typeof p === 'string' && p.length > 0))]
  if (unique.length === 0) return {}

  const supabase = await createClient()
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, SIGNED_URL_TTL_SECONDS)
  if (error || !data) {
    console.error(`[entre-deux] URL signées impossibles (${bucket}) :`, error?.message)
    return {}
  }

  const urls: Record<string, string> = {}
  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl
  }
  return urls
}
