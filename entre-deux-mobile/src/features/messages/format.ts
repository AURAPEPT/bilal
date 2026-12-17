// Propriétaire : MOBILE-SOCIAL
/**
 * Dates des écrans sociaux (messagerie, notifications, amis, modération), comme le site
 * (src/lib/messages/format.ts et src/components/ui/helpers.ts du site).
 *
 * Heure de l'appareil pour la messagerie (bulles, séparateurs de jour). Dates relatives avec
 * `Intl.RelativeTimeFormat('fr')` quand le moteur le fournit ; Hermes ne le fournit pas
 * partout : repli écrit à la main, mêmes textes (« il y a 5 minutes », « hier »).
 */

const DAY_MS = 86_400_000

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('fr-FR') + value.slice(1)
}

/** Horodatage (ms) d'une date ISO, tolérant au format texte de Postgres (« 2026-12-03 14:05:00+00 »). */
export function toTimestamp(iso: string): number {
  const direct = Date.parse(iso)
  if (!Number.isNaN(direct)) return direct
  const fixed = Date.parse(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))
  return Number.isNaN(fixed) ? 0 : fixed
}

/** Date ISO normalisée (format Postgres → ISO 8601). */
export function normalizeIso(iso: string): string {
  return Number.isNaN(Date.parse(iso)) ? new Date(toTimestamp(iso) || Date.now()).toISOString() : iso
}

/** « 14:02 » (heure de l'appareil). */
export function formatMessageTime(iso: string): string {
  const date = new Date(toTimestamp(iso))
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Clé de jour AAAA-MM-JJ (heure de l'appareil). */
export function dayKey(input: string | number): string {
  const date = new Date(typeof input === 'number' ? input : toTimestamp(input))
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** « Aujourd'hui », « Hier », « Lundi », sinon « Lundi 2 décembre » (+ année si différente). */
export function formatDayLabel(iso: string, now: number): string {
  const time = toTimestamp(iso)
  const date = new Date(time)
  const key = dayKey(time)
  if (key === dayKey(now)) return 'Aujourd’hui'
  if (key === dayKey(now - DAY_MS)) return 'Hier'
  const age = now - time
  if (age > 0 && age < 6 * DAY_MS) return capitalize(WEEKDAYS[date.getDay()])
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  const base = `${capitalize(WEEKDAYS[date.getDay()])} ${date.getDate()} ${MONTHS_LONG[date.getMonth()]}`
  return sameYear ? base : `${base} ${date.getFullYear()}`
}

/** « 3 déc. » (même année que `now`) ou « 3 déc. 2025 ». */
export function formatShortDate(input: string | Date, now: number = Date.now()): string {
  const date = typeof input === 'string' ? new Date(toTimestamp(input)) : input
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  const base = `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`
  return sameYear ? base : `${base} ${date.getFullYear()}`
}

/** « 3 décembre 2026 » (heure de l'appareil). */
export function formatLongDate(input: string | Date): string {
  const date = typeof input === 'string' ? new Date(toTimestamp(input)) : input
  return `${date.getDate()} ${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`
}

type RelativeUnit = 'minute' | 'hour' | 'day'
type RelativeFormatter = (value: number, unit: RelativeUnit) => string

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
  }
  const amount = Math.abs(value)
  const word = UNIT_WORDS[unit][amount > 1 ? 1 : 0]
  return value < 0 ? `il y a ${amount} ${word}` : `dans ${amount} ${word}`
}

function createRelativeFormatter(): RelativeFormatter {
  const RTF = typeof Intl !== 'undefined' ? (Intl as { RelativeTimeFormat?: typeof Intl.RelativeTimeFormat }).RelativeTimeFormat : undefined
  if (typeof RTF !== 'function') return fallbackRelative
  try {
    const rtf = new RTF('fr', { numeric: 'auto', style: 'long' })
    return (value, unit) => rtf.format(value, unit).replace(/[  ]/g, ' ')
  } catch {
    return fallbackRelative
  }
}

const relative = createRelativeFormatter()

/**
 * Texte relatif : `long` « il y a 5 minutes », « hier » ; `compact` « 5 min », « 3 h », « 2 j ».
 * Au-delà de 7 jours : date courte (« 3 déc. »).
 */
export function formatRelative(input: string, now: number = Date.now(), variant: 'long' | 'compact' = 'long'): string {
  const time = toTimestamp(input)
  if (!time) return ''
  const seconds = Math.round((time - now) / 1000)
  if (Math.abs(seconds) < 45) return 'à l’instant'
  const minutes = Math.round(seconds / 60)
  const hours = Math.round(seconds / 3600)
  const days = Math.round(seconds / 86400)
  if (variant === 'compact') {
    if (Math.abs(minutes) < 60) return `${Math.abs(minutes)} min`
    if (Math.abs(hours) < 24) return `${Math.abs(hours)} h`
    if (Math.abs(days) < 7) return `${Math.abs(days)} j`
    return formatShortDate(new Date(time), now)
  }
  if (Math.abs(minutes) < 60) return relative(minutes, 'minute')
  if (Math.abs(hours) < 24) return relative(hours, 'hour')
  if (Math.abs(days) < 7) return relative(days, 'day')
  return formatShortDate(new Date(time), now)
}

/** Heure de la liste des conversations : « 14:02 » aujourd'hui, « Hier », « lun. », sinon « 3 déc. ». */
export function formatListTime(iso: string, now: number = Date.now()): string {
  const time = toTimestamp(iso)
  if (!time) return ''
  const key = dayKey(time)
  if (key === dayKey(now)) return formatMessageTime(iso)
  if (key === dayKey(now - DAY_MS)) return 'Hier'
  if (now - time > 0 && now - time < 6 * DAY_MS) return `${WEEKDAYS[new Date(time).getDay()].slice(0, 3)}.`
  return formatShortDate(new Date(time), now)
}

/** Recherche sans accents ni majuscules (« Éloïse » ≈ « eloise »). */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('fr-FR')
    .trim()
}
