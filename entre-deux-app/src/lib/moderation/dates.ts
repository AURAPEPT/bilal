/*
 * Dates des décisions (heure de Paris), isomorphe. Utilisé dans les exposés des motifs et les
 * e-mails : le texte est figé au moment de la décision, il ne dépend pas du navigateur.
 */

const TIME_ZONE = 'Europe/Paris'

const longDate = new Intl.DateTimeFormat('fr-FR', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' })
const longDateTime = new Intl.DateTimeFormat('fr-FR', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** « 3 décembre 2026 » (heure de Paris), ou null si la date est invalide. */
export function formatDayFr(value: string | Date | null | undefined): string | null {
  const date = toDate(value)
  return date ? longDate.format(date) : null
}

/** « 3 décembre 2026 à 14:05 » (heure de Paris), ou null si la date est invalide. */
export function formatDateTimeFr(value: string | Date | null | undefined): string | null {
  const date = toDate(value)
  return date ? longDateTime.format(date) : null
}

/* -------------------------------------------------------------------------- */
/* Suspensions                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Suspension définitive : la base n'a pas de valeur « sans fin » (suspended_until doit être une
 * date future) ; convention du projet = 31/12/9999. Utiliser isPermanentSuspension() pour l'affichage.
 */
export const PERMANENT_SUSPENSION_UNTIL = '9999-12-31T23:59:59.000Z'

/** Vrai si la date de fin correspond à une suspension définitive (année ≥ 9999). */
export function isPermanentSuspension(value: string | Date | null | undefined): boolean {
  const date = toDate(value)
  return date !== null && date.getUTCFullYear() >= 9999
}

export type SuspensionPreset = '24h' | '7d' | '30d' | 'permanent' | 'custom'

export const SUSPENSION_PRESETS: readonly { value: SuspensionPreset; label: string; ms: number | null }[] = [
  { value: '24h', label: '24 heures', ms: 24 * 60 * 60 * 1000 },
  { value: '7d', label: '7 jours', ms: 7 * 24 * 60 * 60 * 1000 },
  { value: '30d', label: '30 jours', ms: 30 * 24 * 60 * 60 * 1000 },
  { value: 'permanent', label: 'Définitive', ms: null },
  { value: 'custom', label: 'Jusqu’à une date', ms: null },
]

/** Durée maximale d'une suspension datée (au-delà : suspension définitive). */
export const MAX_DATED_SUSPENSION_MS = 5 * 365 * 24 * 60 * 60 * 1000

/** « jusqu'au 12 décembre 2026 à 14:05 » ou « définitive » (affichage). */
export function describeSuspensionEnd(value: string | null | undefined): string {
  if (isPermanentSuspension(value)) return 'définitive (sans date de fin)'
  const text = formatDateTimeFr(value)
  return text ? `jusqu’au ${text}` : 'date inconnue'
}

/** Vrai si la suspension est encore en cours. Fonction hors rendu (lit l'horloge). */
export function isSuspensionActive(value: string | null | undefined, now: number): boolean {
  const date = toDate(value)
  return date !== null && date.getTime() > now
}
