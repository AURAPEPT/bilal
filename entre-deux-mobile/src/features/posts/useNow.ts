/**
 * Horloge partagée pour les dates relatives : une seule minuterie (30 s) pour toutes les dates
 * affichées, comme RelativeTime du site.
 * Propriétaire : MOBILE-FIL.
 */
import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
let now = Date.now()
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
  return now
}

/** Heure courante, mise à jour toutes les 30 secondes. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getNow, getNow)
}
