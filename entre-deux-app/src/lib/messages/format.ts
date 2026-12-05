import { useSyncExternalStore } from 'react'

/*
 * Dates de la messagerie (heure d'un message, séparateurs de jour), sans écart
 * d'hydratation : le serveur et la première passe navigateur utilisent Europe/Paris et
 * des dates absolues ; ensuite, fuseau de l'appareil et libellés relatifs (« Hier »).
 */

const SERVER_TIME_ZONE = 'Europe/Paris'

function noopSubscribe() {
  return () => {}
}

let localTimeZone: string | null = null
function getLocalTimeZone(): string {
  localTimeZone ??= Intl.DateTimeFormat().resolvedOptions().timeZone || SERVER_TIME_ZONE
  return localTimeZone
}

/** Fuseau d'affichage : Europe/Paris au rendu serveur, celui de l'appareil ensuite. */
export function useDisplayTimeZone(): string {
  return useSyncExternalStore(noopSubscribe, getLocalTimeZone, () => SERVER_TIME_ZONE)
}

const MINUTE = 60_000
let minuteNow = Math.floor(Date.now() / MINUTE) * MINUTE
const minuteListeners = new Set<() => void>()
let minuteTimer: ReturnType<typeof setInterval> | null = null

function tick() {
  const next = Math.floor(Date.now() / MINUTE) * MINUTE
  if (next !== minuteNow) {
    minuteNow = next
    for (const listener of minuteListeners) listener()
  }
}

function subscribeMinute(listener: () => void) {
  minuteListeners.add(listener)
  tick()
  minuteTimer ??= setInterval(tick, 15_000)
  return () => {
    minuteListeners.delete(listener)
    if (minuteListeners.size === 0 && minuteTimer) {
      clearInterval(minuteTimer)
      minuteTimer = null
    }
  }
}

/** Heure courante arrondie à la minute (null au rendu serveur et à l'hydratation). */
export function useMinuteNow(): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => minuteNow,
    () => null,
  )
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>()
const dayFormatters = new Map<string, Intl.DateTimeFormat>()
const keyFormatters = new Map<string, Intl.DateTimeFormat>()

function formatter(cache: Map<string, Intl.DateTimeFormat>, key: string, make: () => Intl.DateTimeFormat) {
  let value = cache.get(key)
  if (!value) {
    value = make()
    cache.set(key, value)
  }
  return value
}

/** « 14:02 » */
export function formatMessageTime(iso: string, timeZone: string): string {
  return formatter(timeFormatters, timeZone, () =>
    new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone }),
  ).format(new Date(iso))
}

/** Clé de jour (AAAA-MM-JJ) dans le fuseau d'affichage. */
export function dayKey(iso: string | number, timeZone: string): string {
  return formatter(keyFormatters, timeZone, () =>
    new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }),
  ).format(new Date(iso))
}

function capitalize(value: string): string {
  return value.charAt(0).toLocaleUpperCase('fr-FR') + value.slice(1)
}

/** « Aujourd'hui », « Hier », « Lundi », sinon « Lundi 2 décembre » (+ année si différente). */
export function formatDayLabel(iso: string, timeZone: string, now: number | null): string {
  const date = new Date(iso)
  if (now !== null) {
    const key = dayKey(iso, timeZone)
    if (key === dayKey(now, timeZone)) return 'Aujourd’hui'
    if (key === dayKey(now - 86_400_000, timeZone)) return 'Hier'
    const age = now - date.getTime()
    if (age > 0 && age < 6 * 86_400_000) {
      return capitalize(date.toLocaleDateString('fr-FR', { weekday: 'long', timeZone }))
    }
  }
  const sameYear = now === null || dayKey(iso, timeZone).slice(0, 4) === dayKey(now, timeZone).slice(0, 4)
  return capitalize(
    formatter(dayFormatters, `${timeZone}|${sameYear}`, () =>
      new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(sameYear ? {} : { year: 'numeric' }),
        timeZone,
      }),
    ).format(date),
  )
}
