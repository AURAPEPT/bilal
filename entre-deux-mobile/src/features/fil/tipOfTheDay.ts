/**
 * « Astuce du jour » : le post Astuce le plus aimé des dernières 24 h, PARMI LES POSTS DÉJÀ
 * CHARGÉS dans le fil (calcul côté client, aucune requête ni migration en plus). Au moins un
 * « j'aime » : sans ça, pas de mise en avant. Égalité : le plus récent.
 * Propriétaire : MOBILE-FIL.
 */
import type { PostView } from '@/shared/posts/types'

export const TIP_WINDOW_MS = 24 * 60 * 60 * 1000

export function pickTipOfTheDay(
  posts: readonly Pick<PostView, 'id' | 'category' | 'created_at' | 'like_count'>[],
  now: number = Date.now(),
): string | null {
  let best: { id: string; likes: number; at: number } | null = null
  for (const post of posts) {
    if (post.category !== 'tip' || post.like_count < 1) continue
    const at = new Date(post.created_at).getTime()
    if (Number.isNaN(at) || now - at > TIP_WINDOW_MS || at - now > 60_000) continue
    if (!best || post.like_count > best.likes || (post.like_count === best.likes && at > best.at)) {
      best = { id: post.id, likes: post.like_count, at }
    }
  }
  return best?.id ?? null
}
