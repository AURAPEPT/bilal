/**
 * Thème de l'appli : « Auto » (réglage de l'iPhone), « Sombre » ou « Clair ».
 *
 * - Le choix est gardé dans AsyncStorage (clé THEME_STORAGE_KEY).
 * - « Auto » suit le système ; si le système ne dit rien, l'appli est sombre (comme le site).
 * - Le choix est aussi appliqué à iOS (`Appearance.setColorScheme`) : barres de navigation,
 *   onglets, feuilles, alertes et menus natifs prennent le même thème que le contenu.
 *
 *   const { colors, name, preference, setPreference } = useTheme()
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Appearance, useColorScheme } from 'react-native'
import { colors, shadows, type ColorTokens, type ThemeName } from './tokens'

export type ThemePreference = 'auto' | 'dark' | 'light'

export const THEME_STORAGE_KEY = 'entre-deux.theme'

export const THEME_PREFERENCE_LABELS: Record<ThemePreference, string> = {
  auto: 'Auto',
  dark: 'Sombre',
  light: 'Clair',
}

export type Theme = {
  name: ThemeName
  isDark: boolean
  colors: ColorTokens
  shadows: (typeof shadows)[ThemeName]
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
  /** Vrai une fois le choix enregistré relu (l'écran de lancement attend ce moment). */
  ready: boolean
}

/** Thème effectif : la préférence, sinon le système, sinon sombre. */
export function resolveThemeName(preference: ThemePreference, system: string | null | undefined): ThemeName {
  if (preference !== 'auto') return preference
  return system === 'light' ? 'light' : 'dark'
}

function isPreference(value: unknown): value is ThemePreference {
  return value === 'auto' || value === 'dark' || value === 'light'
}

function applyToSystemUi(preference: ThemePreference) {
  // Absent sur certaines plateformes (web) : sans effet alors.
  if (typeof Appearance.setColorScheme === 'function') {
    Appearance.setColorScheme(preference === 'auto' ? 'auto' : preference)
  }
}

const ThemeContext = createContext<Theme | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const [preference, setPreferenceState] = useState<ThemePreference>('auto')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (!active) return
        if (isPreference(stored)) {
          setPreferenceState(stored)
          applyToSystemUi(stored)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    applyToSystemUi(next)
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {})
  }, [])

  const value = useMemo<Theme>(() => {
    const name = resolveThemeName(preference, system)
    return {
      name,
      isDark: name === 'dark',
      colors: colors[name],
      shadows: shadows[name],
      preference,
      setPreference,
      ready,
    }
  }, [preference, system, setPreference, ready])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext)
  if (!theme) throw new Error('useTheme() doit être utilisé sous <ThemeProvider>.')
  return theme
}
