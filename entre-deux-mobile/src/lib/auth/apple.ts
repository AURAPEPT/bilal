/**
 * « Se connecter avec Apple » (natif, iOS 13+) puis session Supabase via `signInWithIdToken`.
 *
 * - Bouton : `AppleAuthenticationButton` officiel, affiché seulement si `isAppleSignInAvailable()`.
 * - Nonce : brut à Supabase, haché à Apple (voir nonce.ts).
 * - Nom : Apple ne le donne qu'à la PREMIÈRE autorisation. On l'enregistre alors dans les
 *   métadonnées du compte (`full_name`, `given_name`, `family_name`). Le trigger de création
 *   de profil du site lit `full_name` (ou `name`) au moment de l'INSERT, donc avant cet appel :
 *   l'écran « Bienvenue » reprend `user_metadata.full_name` pour préremplir « Ton nom ».
 *
 * Doc : https://docs.expo.dev/versions/latest/sdk/apple-authentication/ et
 * https://supabase.com/docs/guides/auth/social-login/auth-apple
 */
import * as AppleAuthentication from 'expo-apple-authentication'
import { Platform } from 'react-native'
import { humanizeError } from '@/shared/errors'
import { supabase } from '../supabase'
import { createAppleNonce } from './nonce'
import type { SignInResult } from './result'

const APPLE_ERROR_MESSAGE = 'La connexion avec Apple n’a pas abouti. Réessaie, ou choisis un autre moyen.'

export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false
  try {
    return await AppleAuthentication.isAvailableAsync()
  } catch {
    return false
  }
}

function isCancel(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'ERR_REQUEST_CANCELED'
}

/** Nom complet à partir des morceaux renvoyés par Apple (null si Apple n'a rien donné). */
export function appleFullName(name: AppleAuthentication.AppleAuthenticationFullName | null): {
  full_name: string
  given_name: string | null
  family_name: string | null
} | null {
  if (!name) return null
  const given = name.givenName?.trim() || null
  const family = name.familyName?.trim() || null
  const full = [given, family].filter(Boolean).join(' ').trim()
  return full ? { full_name: full, given_name: given, family_name: family } : null
}

export async function signInWithApple(): Promise<SignInResult> {
  try {
    const nonce = await createAppleNonce()
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: nonce.hashed,
    })
    if (!credential.identityToken) return { status: 'error', message: APPLE_ERROR_MESSAGE }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: nonce.raw,
    })
    if (error) return { status: 'error', message: humanizeError(error) }

    const name = appleFullName(credential.fullName)
    if (name) {
      // Best effort : la connexion est faite même si l'enregistrement du nom échoue.
      await supabase.auth.updateUser({ data: name }).catch(() => {})
    }
    return { status: 'signed-in' }
  } catch (error) {
    if (isCancel(error)) return { status: 'cancelled' }
    return { status: 'error', message: APPLE_ERROR_MESSAGE }
  }
}

/**
 * Nouvelle autorisation Apple juste avant la suppression du compte : renvoie le code
 * d'autorisation à transmettre à `api.deleteAccount({ appleAuthorizationCode })`
 * (docs/API_V1.md §3 du site), ou null si la personne annule ou si Apple est indisponible.
 */
export async function requestAppleAuthorizationCode(): Promise<string | null> {
  if (!(await isAppleSignInAvailable())) return null
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] })
    return credential.authorizationCode ?? null
  } catch {
    return null
  }
}
