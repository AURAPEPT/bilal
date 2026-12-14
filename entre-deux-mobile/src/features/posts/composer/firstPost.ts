/**
 * Après le PREMIER post publié par le compte : demande d'avis App Store « au bon moment »
 * (contrat docs/handoff/V1_1.md § 4, `maybeAskForReview('first_post')` de CROISSANCE, qui
 * applique ses propres règles : jamais avant 3 jours d'usage, au plus une fois tous les 120 jours,
 * et ne lève jamais d'erreur).
 *
 * « Premier » = le compte n'a qu'un seul post (lecture RLS de ses propres posts, groupes compris) :
 * vrai pour le compte, pas seulement pour l'appareil. Lecture en échec : on ne demande rien.
 * Propriétaire : COMMU (v1.1).
 */
import { maybeAskForReview } from '@/features/croissance/review'
import { supabase } from '@/lib/supabase'

/** Délai avant la demande : laisse l'écran du fil s'afficher (pas en réponse directe au bouton). */
export const FIRST_POST_REVIEW_DELAY_MS = 1500

/** Vrai si `count` (nombre de posts du compte, publication comprise) correspond au premier post. */
export function isFirstPostCount(count: number | null | undefined): boolean {
  return count === 1
}

/** Nombre de posts du compte (null si la lecture échoue). */
export async function countOwnPosts(userId: string): Promise<number | null> {
  const { count, error } = await supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', userId)
  return error ? null : count
}

/** À appeler après une publication réussie. Ne lève jamais d'erreur. */
export async function askReviewAfterFirstPost(userId: string, wait: (ms: number) => Promise<void> = delay): Promise<boolean> {
  try {
    if (!isFirstPostCount(await countOwnPosts(userId))) return false
    await wait(FIRST_POST_REVIEW_DELAY_MS)
    return await maybeAskForReview('first_post')
  } catch {
    return false
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
