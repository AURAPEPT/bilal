/**
 * Formatage des dates et des compteurs, comme le site (src/components/ui/helpers.ts du site :
 * `formatRelative`, `formatShortDate`).
 *
 * `Intl.RelativeTimeFormat('fr')` est utilisé quand le moteur le fournit. Hermes ne le fournit
 * pas partout : un repli en français écrit à la main donne les mêmes textes (« il y a 5 minutes »,
 * « hier », « avant-hier »). À vérifier sur un iPhone (docs/TESTING.md).
 * Propriétaire : MOBILE-FIL.
 */

export type RelativeUnit = 'minute' | 'hour' | 'day'
export type RelativeFormatter = (value: number, unit: RelativeUnit) => string

const UNIT_WORDS: Record<RelativeUnit, [string, string]> = {
  minute: ['minute', 'minutes'],
  hour: ['heure', 'heures'],
  day: ['jour', 'jours'],
}

/** Repli sans Intl.RelativeTimeFormat (mêmes textes que `numeric: 'auto'` en français). */
export const fallbackRelative: RelativeFormatter = (value, unit) => {
  if (unit === 'day') {
    if (value === 0) return 'aujourd’hui'
    if (value === -1) return 'hier'
    if (value === -2) return 'avant-hier'
    if (value === 1) return 'demain'
    if (value === 2) return 'après-demain'
  }
  const amount = Math.abs(value)
  const word = UNIT_WORDS[unit][amount > 1 ? 1 : 0]
  return value < 0 ? `il y a ${amount} ${word}` : `dans ${amount} ${word}`
}

/** Formateur du moteur si disponible, sinon le repli. */
export function createRelativeFormatter(): RelativeFormatter {
  const RTF = typeof Intl !== 'undefined' ? (Intl as { RelativeTimeFormat?: typeof Intl.RelativeTimeFormat }).RelativeTimeFormat : undefined
  if (typeof RTF !== 'function') return fallbackRelative
  try {
    const rtf = new RTF('fr', { numeric: 'auto', style: 'long' })
    // Espaces insécables du moteur → espaces simples (lecture et tests identiques).
    return (value, unit) => rtf.format(value, unit).replace(/ | /g, ' ')
  } catch {
    return fallbackRelative
  }
}

const relative = createRelativeFormatter()

const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const MONTHS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** « 3 déc. » (même année que `now`) ou « 3 déc. 2025 ». Fuseau de l'appareil. */
export function formatShortDate(date: Date, now: number = Date.now()): string {
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  const base = `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`
  return sameYear ? base : `${base} ${date.getFullYear()}`
}

/** « décembre 2026 » (date d'arrivée d'un membre). */
export function formatMonthYear(date: Date): string {
  return `${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`
}

/**
 * Texte relatif en français.
 * - `long` : « à l'instant », « il y a 5 minutes », « hier » ;
 * - `compact` : « 5 min », « 3 h », « 2 j ».
 * Au-delà de 7 jours : date courte (« 3 déc. »).
 */
export function formatRelative(
  input: string | Date,
  now: number = Date.now(),
  variant: 'long' | 'compact' = 'long',
  format: RelativeFormatter = relative,
): string {
  const date = typeof input === 'string' ? new Date(input) : input
  if (Number.isNaN(date.getTime())) return ''
  const seconds = Math.round((date.getTime() - now) / 1000)
  if (Math.abs(seconds) < 45) return 'à l’instant'
  const minutes = Math.round(seconds / 60)
  const hours = Math.round(seconds / 3600)
  const days = Math.round(seconds / 86400)
  if (variant === 'compact') {
    if (Math.abs(minutes) < 60) return `${Math.abs(minutes)} min`
    if (Math.abs(hours) < 24) return `${Math.abs(hours)} h`
    if (Math.abs(days) < 7) return `${Math.abs(days)} j`
    return formatShortDate(date, now)
  }
  if (Math.abs(minutes) < 60) return format(minutes, 'minute')
  if (Math.abs(hours) < 24) return format(hours, 'hour')
  if (Math.abs(days) < 7) return format(days, 'day')
  return formatShortDate(date, now)
}

/** « 1 commentaire », « 3 commentaires », « 0 commentaire » (règle française : 0 et 1 au singulier). */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${Math.abs(count) > 1 ? pluralForm : singular}`
}
