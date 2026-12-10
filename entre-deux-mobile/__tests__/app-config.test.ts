/// <reference types="node" />
import { describe, expect, it, jest } from '@jest/globals'
import type { ConfigContext, ExpoConfig } from 'expo/config'

type Plugin = string | [string, unknown]

function load(env: Record<string, string | undefined> = {}): ExpoConfig {
  const saved = { ...process.env }
  Object.assign(process.env, env)
  try {
    let config: ExpoConfig | undefined
    jest.isolateModules(() => {
      const mod = require('../app.config') as { default: (ctx: ConfigContext) => ExpoConfig }
      config = mod.default({ config: {} } as ConfigContext)
    })
    return config!
  } finally {
    process.env = saved
  }
}

const pluginNames = (config: ExpoConfig) => ((config.plugins ?? []) as Plugin[]).map((p) => (Array.isArray(p) ? p[0] : p))

describe('app.config.ts', () => {
  it('pose l’identité de l’appli', () => {
    const config = load({ APP_BUNDLE_ID: '' })
    expect(config.name).toBe('Entre-Deux')
    expect(config.slug).toBe('entre-deux')
    expect(config.scheme).toBe('entredeux')
    expect(config.userInterfaceStyle).toBe('automatic')
    expect(config.ios?.bundleIdentifier).toBe('fr.entredeux.app')
    expect(config.ios?.supportsTablet).toBe(false)
    expect(config.ios?.usesAppleSignIn).toBe(true)
    expect(config.experiments?.typedRoutes).toBe(true)
  })

  it('prend l’identifiant de l’éditeur dans APP_BUNDLE_ID', () => {
    expect(load({ APP_BUNDLE_ID: 'com.editeur.entredeux' }).ios?.bundleIdentifier).toBe('com.editeur.entredeux')
  })

  it('déclare les icônes claire, sombre et teintée', () => {
    expect(load().ios?.icon).toEqual({
      light: './assets/icon.png',
      dark: './assets/icon-dark.png',
      tinted: './assets/icon-tinted.png',
    })
  })

  it('laisse la question du chiffrement et la compatibilité de design à l’éditeur', () => {
    const config = load()
    expect(config.ios?.config?.usesNonExemptEncryption).toBeUndefined()
    expect(config.ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBeUndefined()
    expect(config.ios?.infoPlist?.UIDesignRequiresCompatibility).toBeUndefined()
  })

  it('n’ajoute Google Sign-In que si l’identifiant iOS est fourni, avec le schéma inversé', () => {
    expect(pluginNames(load({ EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '' }))).not.toContain('@react-native-google-signin/google-signin')
    const config = load({ EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '123-abc.apps.googleusercontent.com' })
    const google = (config.plugins as Plugin[]).find((p) => Array.isArray(p) && p[0] === '@react-native-google-signin/google-signin')
    expect(google).toEqual(['@react-native-google-signin/google-signin', { iosUrlScheme: 'com.googleusercontent.apps.123-abc' }])
  })

  it('rappels locaux seulement : pas de notifications distantes (push) en v1', () => {
    const plugin = (load().plugins as Plugin[]).find((p) => Array.isArray(p) && p[0] === 'expo-notifications')
    expect(plugin).toEqual(['expo-notifications', { enableRemoteNotifications: false }])
  })

  it('écrit les textes d’autorisation en français', () => {
    const picker = (load().plugins as Plugin[]).find((p) => Array.isArray(p) && p[0] === 'expo-image-picker') as [string, Record<string, string>]
    for (const text of Object.values(picker[1])) expect(text).toMatch(/^Entre-Deux /)
  })
})
