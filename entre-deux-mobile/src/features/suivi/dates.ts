/**
 * Dates de Mon suivi, en heure LOCALE du téléphone.
 *
 * Les dates d'envoi et de relance sont des jours du calendrier (« 2026-12-15 »), sans heure ni
 * fuseau : une candidature envoyée le 15 reste envoyée le 15, même après un voyage ou un
 * changement d'heure. Les calculs passent par `new Date(année, mois, jour)` (minuit local), qui
 * gère les changements d'heure sans décalage d'un jour.
 */

/** Jour du calendrier au format AAAA-MM-JJ. */
export type LocalDate = string

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

/** Relance proposée par défaut : 7 jours après l'envoi (docs/FONCTIONNALITES.md §4.1). */
export const DEFAULT_FOLLOW_UP_DAYS = 7

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Jour local d'une date (« 2026-12-15 »). */
export function toLocalDate(date: Date): LocalDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Vrai si la chaîne est un jour existant (refuse « 2026-02-30 »). */
export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false
  const match = LOCAL_DATE.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

/** Minuit local du jour donné. Lève une erreur si le format est invalide. */
export function parseLocalDate(value: LocalDate): Date {
  const match = LOCAL_DATE.exec(value)
  if (!match) throw new Error('Date invalide')
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

/** Jour décalé de `days` jours (négatif : avant). */
export function addDays(value: LocalDate, days: number): LocalDate {
  const date = parseLocalDate(value)
  return toLocalDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days))
}

/** Nombre de jours entre deux jours (b - a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  const ms = parseLocalDate(b).getTime() - parseLocalDate(a).getTime()
  // Arrondi : un jour de changement d'heure dure 23 ou 25 heures.
  return Math.round(ms / 86_400_000)
}

/** Date de relance par défaut : envoi + 7 jours. */
export function defaultFollowUp(sentOn: LocalDate): LocalDate {
  return addDays(sentOn, DEFAULT_FOLLOW_UP_DAYS)
}

/** Lundi (premier jour) et dimanche (dernier jour) de la semaine qui contient `now`, en heure locale. */
export function weekBounds(now: Date): { start: LocalDate; end: LocalDate } {
  // getDay() : 0 = dimanche … 6 = samedi. Semaine française : du lundi au dimanche.
  const offset = (now.getDay() + 6) % 7
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
  const start = toLocalDate(monday)
  return { start, end: addDays(start, 6) }
}

/** Vrai si le jour est dans la semaine (lundi → dimanche) de `now`. */
export function isInWeek(value: LocalDate, now: Date): boolean {
  const { start, end } = weekBounds(now)
  // Comparaison lexicographique valable pour le format AAAA-MM-JJ.
  return value >= start && value <= end
}

const weekdayDayMonth = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
const dayMonthYear = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** « lun. 15 déc. » (année ajoutée si ce n'est pas l'année en cours). */
export function formatDay(value: LocalDate, now: Date = new Date()): string {
  const date = parseLocalDate(value)
  return (date.getFullYear() === now.getFullYear() ? weekdayDayMonth : dayMonthYear).format(date)
}

/** « lundi 15 décembre » (lu par VoiceOver). */
export function formatDayLong(value: LocalDate): string {
  return longDay.format(parseLocalDate(value))
}

/** « aujourd'hui », « demain », « hier », sinon « lun. 15 déc. ». */
export function formatDayRelative(value: LocalDate, now: Date = new Date()): string {
  const diff = daysBetween(toLocalDate(now), value)
  if (diff === 0) return 'aujourd’hui'
  if (diff === 1) return 'demain'
  if (diff === -1) return 'hier'
  return formatDay(value, now)
}
