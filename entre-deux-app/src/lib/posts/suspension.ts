/**
 * Fin de suspension en cours d'un compte (profiles.suspended_until), ou null si le compte
 * peut publier. Fonction hors rendu : lit l'horloge au moment de l'appel.
 */
export function activeSuspension(suspendedUntil: string | null | undefined): Date | null {
  if (!suspendedUntil) return null
  const until = new Date(suspendedUntil)
  return Number.isNaN(until.getTime()) || until.getTime() <= Date.now() ? null : until
}
