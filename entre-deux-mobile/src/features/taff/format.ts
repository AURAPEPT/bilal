/**
 * Textes des offres (repris de offer-card.tsx du site).
 */
const DAY_MS = 24 * 60 * 60 * 1000

/** « Personne pour l'instant », « 1 personne intéressée », « 3 personnes intéressées ». */
export function interestLabel(count: number): string {
  if (count <= 0) return 'Personne pour l’instant'
  return count === 1 ? '1 personne intéressée' : `${count} personnes intéressées`
}

/** Moins de 3 jours avant l'expiration (texte mis en avant, comme le site). */
export function expiresSoon(expiresAt: string, now: number): boolean {
  return new Date(expiresAt).getTime() - now < 3 * DAY_MS
}

/** Description longue : repliée sur la carte (« Lire la suite »). */
export function isLongDescription(text: string): boolean {
  return text.length > 280 || text.split('\n').length > 5
}
