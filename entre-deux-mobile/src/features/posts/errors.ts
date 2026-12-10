/**
 * Messages d'erreur affichables. `humanizeError()` (src/shared/errors.ts) traduit les erreurs
 * Supabase ; une `UserFacingError` porte un message déjà écrit pour la personne (en français),
 * comme `MediaError` (src/lib/media.ts) et `ApiError` (src/lib/api.ts).
 * Propriétaire : MOBILE-FIL.
 */
import { ApiError } from '@/lib/api'
import { MediaError } from '@/lib/media'
import { humanizeError } from '@/shared/errors'

export class UserFacingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserFacingError'
  }
}

/** Message à afficher pour n'importe quelle erreur (jamais de détail technique). */
export function describeError(error: unknown): string {
  if (error instanceof UserFacingError || error instanceof MediaError || error instanceof ApiError) return error.message
  return humanizeError(error)
}
