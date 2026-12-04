import { NextResponse, type NextRequest } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import {
  DEFAULT_AFTER_LOGIN,
  loginErrorFromAuth,
  safeNextPath,
  type LoginErrorCode,
} from '@/lib/profiles/auth-redirect'
import { createClient } from '@/lib/supabase/server'

/*
 * Retour de Google / Apple / du lien magique (propriétaire : agent COMPTES).
 * - `?code=` : flux PKCE, échangé avec le vérificateur posé en cookie lors de la demande.
 * - `?token_hash=&type=` : lien e-mail vérifié côté serveur (gabarit d'e-mail personnalisé,
 *   utile quand le lien est ouvert sur un autre appareil que celui de la demande).
 * - `?error=` : refus ou annulation chez le fournisseur.
 * Ensuite : /bienvenue si le profil n'est pas terminé, sinon `next` (chemin interne sûr).
 * Les cookies de session posés par le client serveur partent avec la redirection.
 */

const EMAIL_OTP_TYPES: readonly EmailOtpType[] = ['email', 'magiclink', 'signup', 'invite', 'recovery', 'email_change']

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (EMAIL_OTP_TYPES as readonly string[]).includes(value)
}

function noStoreRedirect(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url), { status: 303 })
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

function loginError(request: NextRequest, code: LoginErrorCode, next: string): NextResponse {
  const params = new URLSearchParams({ error: code })
  if (next !== DEFAULT_AFTER_LOGIN) params.set('next', next)
  return noStoreRedirect(request, `/connexion?${params.toString()}`)
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const next = safeNextPath(params.get('next'))

  // Refus / annulation chez le fournisseur, ou lien expiré signalé par Supabase.
  const providerError = params.get('error_code') ?? params.get('error')
  if (providerError) return loginError(request, loginErrorFromAuth(providerError), next)

  const code = params.get('code')
  const tokenHash = params.get('token_hash')
  const type = params.get('type')

  let supabase: Awaited<ReturnType<typeof createClient>>
  try {
    supabase = await createClient()
  } catch {
    return loginError(request, 'indisponible', next)
  }

  let userId: string | null = null
  try {
    if (code && code.length <= 512) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) return loginError(request, loginErrorFromAuth(error.code), next)
      userId = data.user?.id ?? null
    } else if (tokenHash && tokenHash.length <= 512 && isEmailOtpType(type)) {
      const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
      if (error) return loginError(request, loginErrorFromAuth(error.code), next)
      userId = data.user?.id ?? null
    } else {
      return loginError(request, 'lien', next)
    }
  } catch (error) {
    console.error('[entre-deux] Échange de session impossible :', error)
    return loginError(request, 'connexion', next)
  }

  if (!userId) return loginError(request, 'connexion', next)

  // Profil pas encore terminé → onboarding (en gardant la destination).
  const { data: profile } = await supabase.from('profiles').select('onboarded_at').eq('id', userId).maybeSingle()
  if (!profile?.onboarded_at) {
    const welcome = next !== DEFAULT_AFTER_LOGIN ? `/bienvenue?next=${encodeURIComponent(next)}` : '/bienvenue'
    return noStoreRedirect(request, welcome)
  }
  return noStoreRedirect(request, next)
}
