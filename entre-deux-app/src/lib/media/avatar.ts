import { getSupabaseEnv } from '@/lib/supabase/env'

/** Format imposé par la base pour profiles.avatar_path / communities.avatar_path. */
const AVATAR_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/

/**
 * URL publique d'un avatar (bucket public `avatars`) à partir de `avatar_path`.
 * Isomorphe (serveur et navigateur), sans appel réseau. Renvoie null si le chemin est vide
 * ou invalide, ou si Supabase n'est pas configuré : afficher alors les initiales.
 * Chaque nouvel avatar a un nouveau nom de fichier : pas de problème de cache navigateur.
 */
export function avatarUrl(path: string | null): string | null {
  if (!path || !AVATAR_PATH.test(path)) return null
  const env = getSupabaseEnv()
  if (!env) return null
  return `${env.url}/storage/v1/object/public/avatars/${path}`
}
