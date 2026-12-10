/**
 * « Continuer avec Google » (SDK Google natif) puis session Supabase via `signInWithIdToken`.
 *
 * - Nécessite un build de développement ou de production (module natif : pas dans Expo Go).
 * - Masqué si EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ou EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID manque, et
 *   sur le web (la bibliothèque n'y est pas disponible en version libre).
 * - `webClientId` : audience du jeton d'identité, à déclarer dans Supabase (Client IDs du
 *   fournisseur Google), avec l'identifiant iOS. Le SDK iOS de Google met dans le jeton un nonce
 *   que l'appli ne connaît pas : il faut activer « Skip nonce check » côté Supabase (docs/SETUP.md).
 *
 * Doc : https://react-native-google-signin.github.io/docs/ et
 * https://supabase.com/docs/guides/auth/social-login/auth-google
 */
import { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin'
import { Platform } from 'react-native'
import { humanizeError } from '@/shared/errors'
import { envResult } from '../env'
import { supabase } from '../supabase'
import type { SignInResult } from './result'

const GOOGLE_ERROR_MESSAGE = 'La connexion avec Google n’a pas abouti. Réessaie, ou choisis un autre moyen.'

let configured = false

/** Vrai si le bouton Google peut être proposé (iPhone + identifiants fournis). */
export function isGoogleSignInEnabled(): boolean {
  return Platform.OS === 'ios' && envResult.ok && envResult.env.google !== null
}

function ensureConfigured(): boolean {
  if (configured) return true
  if (!isGoogleSignInEnabled() || !envResult.ok || !envResult.env.google) return false
  GoogleSignin.configure({
    iosClientId: envResult.env.google.iosClientId,
    webClientId: envResult.env.google.webClientId,
  })
  configured = true
  return true
}

export async function signInWithGoogle(): Promise<SignInResult> {
  if (!ensureConfigured()) return { status: 'error', message: GOOGLE_ERROR_MESSAGE }
  try {
    const response = await GoogleSignin.signIn()
    if (isCancelledResponse(response)) return { status: 'cancelled' }
    const idToken = response.data.idToken
    if (!idToken) return { status: 'error', message: GOOGLE_ERROR_MESSAGE }

    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken })
    if (error) return { status: 'error', message: humanizeError(error) }
    return { status: 'signed-in' }
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) return { status: 'cancelled' }
    if (isErrorWithCode(error) && error.code === statusCodes.IN_PROGRESS) return { status: 'cancelled' }
    return { status: 'error', message: GOOGLE_ERROR_MESSAGE }
  }
}

/** Oublie le compte Google choisi (déconnexion) : la prochaine connexion redemande le compte. */
export async function forgetGoogleAccount(): Promise<void> {
  if (!configured) return
  await GoogleSignin.signOut().catch(() => null)
}
