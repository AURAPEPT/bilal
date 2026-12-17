'use client'

import { useId, useLayoutEffect, useSyncExternalStore } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/cn'
import { THEME_COOKIE } from './theme-script'

export type ThemePreference = 'system' | 'light' | 'dark'

/** Couleurs de la barre du navigateur (meta theme-color), alignées sur --bg. */
const THEME_COLORS = { light: '#fbf7f0', dark: '#0e0d22' } as const

const listeners = new Set<() => void>()

function readPreference(): ThemePreference {
  const match = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark)(?:;|$)`))
  return (match?.[1] as ThemePreference | undefined) ?? 'system'
}

function applyPreference(pref: ThemePreference) {
  const root = document.documentElement
  if (pref === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', pref)

  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const media = meta.getAttribute('media') ?? ''
    const systemColor = media.includes('light') ? THEME_COLORS.light : THEME_COLORS.dark
    meta.setAttribute('content', pref === 'system' ? systemColor : THEME_COLORS[pref])
  })
}

/**
 * Change le thème et le mémorise (cookie 1 an). 'system' = suit l'appareil.
 * Utilisable hors React (ex. depuis un gestionnaire d'événement).
 */
export function setThemePreference(pref: ThemePreference) {
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie =
    pref === 'system'
      ? `${THEME_COOKIE}=; path=/; max-age=0; SameSite=Lax${secure}`
      : `${THEME_COOKIE}=${pref}; path=/; max-age=31536000; SameSite=Lax${secure}`
  applyPreference(pref)
  listeners.forEach((notify) => notify())
}

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

/** Préférence de thème courante ('system' pendant le rendu serveur). */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, readPreference, () => 'system')
}

/**
 * À monter une fois dans le layout racine. Ré-applique le thème mémorisé
 * après l'hydratation (le mode strict de React réinitialise les attributs
 * de <html> en dev, et une CSP stricte peut bloquer le script inline).
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    applyPreference(readPreference())
  }, [])
  return null
}

const OPTIONS = [
  { value: 'system', label: 'Auto', icon: Monitor },
  { value: 'dark', label: 'Sombre', icon: Moon },
  { value: 'light', label: 'Clair', icon: Sun },
] as const

export type ThemeSwitchProps = {
  /** Légende du groupe (lue par les lecteurs d'écran ; visible si showLegend). */
  legend?: string
  showLegend?: boolean
  className?: string
}

/**
 * Sélecteur segmenté Auto / Sombre / Clair (boutons radio natifs :
 * flèches du clavier, lecteurs d'écran OK). À placer dans /parametres.
 */
export function ThemeSwitch({ legend = 'Thème', showLegend = false, className }: ThemeSwitchProps) {
  const pref = useThemePreference()
  const name = useId()

  return (
    <fieldset className={cn('min-w-0', className)}>
      <legend className={cn(showLegend ? 'mb-2 text-sm font-semibold text-ink' : 'sr-only')}>{legend}</legend>
      <div className="inline-flex w-full max-w-sm rounded-full border border-line bg-surface-2 p-1">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <label
            key={value}
            className={cn(
              'relative flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted transition-colors',
              'hover:text-ink has-[:checked]:bg-surface has-[:checked]:text-ink has-[:checked]:shadow-card',
              'has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
            )}
          >
            <input
              type="radio"
              name={name}
              value={value}
              checked={pref === value}
              onChange={() => setThemePreference(value)}
              className="sr-only"
            />
            <Icon className="size-4" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
