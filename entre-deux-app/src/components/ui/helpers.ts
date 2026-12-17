/*
 * Utilitaires purs du kit, sans 'use client' : utilisables depuis un composant
 * serveur comme client. (Une valeur exportée par un module 'use client' devient
 * une simple référence côté serveur : on ne peut ni l'appeler ni la lire.)
 */
import { cn } from '@/lib/cn'

/** Concatène des ids pour aria-describedby / aria-labelledby (ignore les vides). */
export function joinIds(...ids: (string | undefined | null | false)[]) {
  return ids.filter(Boolean).join(' ') || undefined
}

/** Classes communes aux champs texte (Input, Textarea, Select). */
export const fieldControlClasses = cn(
  'w-full min-w-0 rounded-field border border-line-strong bg-surface-2 text-base text-ink sm:text-[0.9375rem]',
  'transition-[border-color,background-color] duration-150 hover:border-muted',
  'focus-visible:outline-offset-1 aria-invalid:border-danger',
  'disabled:cursor-not-allowed disabled:opacity-60 read-only:bg-surface',
)

/** « Lina Benali » → « LB », « yanis_92 » → « Y ». */
export function initialsOf(name: string) {
  const letters = name
    .trim()
    .split(/[\s\-_.]+/)
    .map((part) => part.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('')
  return letters ? letters.toLocaleUpperCase('fr-FR') : '?'
}

/* ── Dates ─────────────────────────────────────────────────────────────── */

const TIME_ZONE = 'Europe/Paris'
const rtfLong = new Intl.RelativeTimeFormat('fr', { numeric: 'auto', style: 'long' })
const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: TIME_ZONE })
const dayMonthYear = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE })
const yearOnly = new Intl.DateTimeFormat('fr-FR', { year: 'numeric', timeZone: TIME_ZONE })
const fullDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: TIME_ZONE })

/** « 3 déc. » (même année que `current`) ou « 3 déc. 2025 ». Fuseau Europe/Paris. */
export function formatShortDate(date: Date, current: number | null = null) {
  const sameYear = current !== null && yearOnly.format(date) === yearOnly.format(current)
  return (sameYear ? dayMonth : dayMonthYear).format(date)
}

/** « vendredi 4 décembre 2026 à 14:05 » (infobulles, attributs title). */
export function formatFullDate(date: Date) {
  return fullDate.format(date)
}

/**
 * Texte relatif en français.
 * compact : « 5 min », « 3 h », « 2 j » ; long : « il y a 5 minutes », « hier ».
 * Au-delà de 7 jours : date courte (« 3 déc. »).
 */
export function formatRelative(date: Date, current: number, variant: 'long' | 'compact' = 'long') {
  const seconds = Math.round((date.getTime() - current) / 1000)
  if (Math.abs(seconds) < 45) return "à l'instant"
  const minutes = Math.round(seconds / 60)
  const hours = Math.round(seconds / 3600)
  const days = Math.round(seconds / 86400)
  if (variant === 'compact') {
    if (Math.abs(minutes) < 60) return `${Math.abs(minutes)} min`
    if (Math.abs(hours) < 24) return `${Math.abs(hours)} h`
    if (Math.abs(days) < 7) return `${Math.abs(days)} j`
    return formatShortDate(date, current)
  }
  if (Math.abs(minutes) < 60) return rtfLong.format(minutes, 'minute')
  if (Math.abs(hours) < 24) return rtfLong.format(hours, 'hour')
  if (Math.abs(days) < 7) return rtfLong.format(days, 'day')
  return formatShortDate(date, current)
}
