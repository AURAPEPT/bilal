import { describe, expect, it } from '@jest/globals'
import { readEnv, type EnvSource } from '../env'

const valid: EnvSource = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co/',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'cle-anon',
  EXPO_PUBLIC_SITE_URL: 'https://entre-deux.fr',
  EXPO_PUBLIC_CONTACT_EMAIL: 'contact@entre-deux.fr',
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: undefined,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: undefined,
}

describe('readEnv', () => {
  it('accepte une configuration complète et retire le « / » final', () => {
    const result = readEnv(valid)
    expect(result).toEqual({
      ok: true,
      env: {
        supabaseUrl: 'https://abc.supabase.co',
        supabaseAnonKey: 'cle-anon',
        siteUrl: 'https://entre-deux.fr',
        contactEmail: 'contact@entre-deux.fr',
        google: null,
      },
    })
  })

  it('liste chaque variable manquante par son nom, sans valeur', () => {
    const result = readEnv({ ...valid, EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_ANON_KEY: '  ' })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.problems).toEqual([
      { name: 'EXPO_PUBLIC_SUPABASE_URL', reason: 'manquante' },
      { name: 'EXPO_PUBLIC_SUPABASE_ANON_KEY', reason: 'manquante' },
    ])
  })

  it('exige https:// sauf pour une machine locale (ou en développement)', () => {
    expect(readEnv({ ...valid, EXPO_PUBLIC_SITE_URL: 'http://entre-deux.fr' }).ok).toBe(false)
    expect(readEnv({ ...valid, EXPO_PUBLIC_SITE_URL: 'http://127.0.0.1:3000' }).ok).toBe(true)
    expect(readEnv({ ...valid, EXPO_PUBLIC_SITE_URL: 'http://192.168.1.20:3000' }, true).ok).toBe(true)
    expect(readEnv({ ...valid, EXPO_PUBLIC_SITE_URL: 'ftp://entre-deux.fr' }, true).ok).toBe(false)
  })

  it('refuse une adresse avec paramètres, une adresse invalide ou un e-mail invalide', () => {
    expect(readEnv({ ...valid, EXPO_PUBLIC_SITE_URL: 'https://entre-deux.fr/?x=1' }).ok).toBe(false)
    expect(readEnv({ ...valid, EXPO_PUBLIC_SUPABASE_URL: 'pas une url' }).ok).toBe(false)
    expect(readEnv({ ...valid, EXPO_PUBLIC_CONTACT_EMAIL: 'contact' }).ok).toBe(false)
  })

  it('active Google seulement avec les deux identifiants valides', () => {
    const ios = '123-abc.apps.googleusercontent.com'
    const web = '123-def.apps.googleusercontent.com'
    const both = readEnv({ ...valid, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: ios, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: web })
    expect(both.ok && both.env.google).toEqual({ iosClientId: ios, webClientId: web })
    const one = readEnv({ ...valid, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: ios })
    expect(one.ok && one.env.google).toBeNull()
    expect(readEnv({ ...valid, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: 'mauvais' }).ok).toBe(false)
  })
})
