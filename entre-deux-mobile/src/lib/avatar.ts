/**
 * URL publique d'un avatar (bucket public `avatars`) à partir de `avatar_path`, comme
 * src/lib/media/avatar.ts du site. Renvoie null si le chemin est vide ou invalide, ou si la
 * configuration manque : afficher alors les initiales.
 */
import { envResult } from './env'

/** Format imposé par la base pour profiles.avatar_path / communities.avatar_path. */
export const AVATAR_PATH_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/

export function avatarUrl(path: string | null | undefined, supabaseUrl: string | null = envResult.ok ? envResult.env.supabaseUrl : null): string | null {
  if (!path || !AVATAR_PATH_PATTERN.test(path) || !supabaseUrl) return null
  return `${supabaseUrl}/storage/v1/object/public/avatars/${path}`
}
