'use client'

import { useSyncExternalStore } from 'react'
import { cn } from '@/lib/cn'
import { formatFullDate, formatRelative, formatShortDate } from './helpers'

/* Horloge partagée : une seule minuterie pour toutes les dates affichées. */
let now: number | null = null
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function subscribe(onTick: () => void) {
  listeners.add(onTick)
  if (!timer) {
    now = Date.now()
    timer = setInterval(() => {
      now = Date.now()
      listeners.forEach((notify) => notify())
    }, 30_000)
  }
  return () => {
    listeners.delete(onTick)
    if (listeners.size === 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}
function getNow() {
  if (now === null) now = Date.now()
  return now
}
function getServerNow() {
  return null
}

export type RelativeTimeProps = {
  /** Date ISO (colonne timestamptz de Supabase) ou objet Date. */
  date: string | Date
  /** long (défaut) : « il y a 5 minutes » ; compact : « 5 min » (lu en version longue). */
  variant?: 'long' | 'compact'
  className?: string
}

/**
 * Date relative en français, mise à jour toute seule (Intl.RelativeTimeFormat 'fr').
 * Rendu serveur : date absolue (fuseau Europe/Paris), remplacée après hydratation.
 * Au-delà de 7 jours : « 3 déc. ». Survol : date complète.
 */
export function RelativeTime({ date, variant = 'long', className }: RelativeTimeProps) {
  const current = useSyncExternalStore(subscribe, getNow, getServerNow)
  const value = typeof date === 'string' ? new Date(date) : date
  if (Number.isNaN(value.getTime())) return null

  const text = current === null ? formatShortDate(value) : formatRelative(value, current, variant)
  const spoken = current === null ? text : formatRelative(value, current, 'long')

  return (
    <time dateTime={value.toISOString()} title={formatFullDate(value)} className={cn('whitespace-nowrap', className)}>
      {variant === 'compact' && spoken !== text ? (
        <>
          <span aria-hidden="true">{text}</span>
          <span className="sr-only">{spoken}</span>
        </>
      ) : (
        text
      )}
    </time>
  )
}
