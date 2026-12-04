'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { humanizeError, isNetworkError } from '@/lib/errors'
import { DEFAULT_AFTER_LOGIN, safeNextPath } from '@/lib/profiles/auth-redirect'
import { getSiteUrl } from '@/lib/supabase/env'
import { createClient } from '@/lib/supabase/server'

/*
 * Connexion (propriétaire : agent COMPTES).
 * - OAuth Google / Apple : flux PKCE. Le vérificateur est posé en cookie par le client
 *   serveur, puis /auth/callback échange le code. Fonctionne aussi sans JavaScript
 *   (formulaire POST → redirection 303 vers le fournisseur ; autorisé par la CSP form-action).
 * - Lien magique : signInWithOtp (création du compte si besoin). Réponse NEUTRE : on ne dit
 *   jamais si une adresse a déjà un compte.
 */

const providerSchema = z.enum(['google', 'apple'])

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email())

/** Adresse de retour après le fournisseur ou le lien e-mail (même origine que le site). */
function callbackUrl(next: string): string {
  const url = new URL('/auth/callback', `${getSiteUrl()}/`)
  if (next !== DEFAULT_AFTER_LOGIN) url.searchParams.set('next', next)
  return url.toString()
}

function loginPageWithError(code: string, next: string): string {
  const params = new URLSearchParams({ error: code })
  if (next !== DEFAULT_AFTER_LOGIN) params.set('next', next)
  return `/connexion?${params.toString()}`
}

/**
 * « Continuer avec Google / Apple » : formulaire avec un bouton `name="provider"`
 * (`google` | `apple`) et un champ caché `next`. Redirige vers le fournisseur.
 */
export async function signInWithProvider(formData: FormData): Promise<void> {
  const next = safeNextPath(formData.get('next'))
  const provider = providerSchema.safeParse(formData.get('provider'))
  if (!provider.success) redirect(loginPageWithError('connexion', next))

  let target: string | null = null
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: provider.data,
      options: {
        redirectTo: callbackUrl(next),
        skipBrowserRedirect: true,
        // Google : laisse choisir le compte (appareils partagés).
        ...(provider.data === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    })
    if (!error && data.url && data.url.startsWith('http')) target = data.url
    else if (error) console.error('[entre-deux] OAuth impossible :', error.code ?? error.message)
  } catch (error) {
    console.error('[entre-deux] OAuth impossible :', error)
  }

  // redirect() hors du try : il fonctionne en levant une exception.
  redirect(target ?? loginPageWithError('indisponible', next))
}

export type MagicLinkState =
  | { status: 'idle' }
  | { status: 'sent'; email: string }
  | { status: 'error'; error: string; field: boolean; email: string }

/** Erreurs qu'on peut afficher sans rien révéler de l'existence ou de l'état d'un compte. */
function isDisplayableOtpError(error: { status?: number; code?: string }): boolean {
  if (error.status === 429) return true
  if (error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') return true
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return true
  return typeof error.status === 'number' && error.status >= 500
}

/**
 * « Recevoir un lien par e-mail » (useActionState). Champs : `email`, `next`.
 * Succès neutre : « Vérifie ta boîte mail », que l'adresse ait déjà un compte ou non.
 */
export async function requestMagicLink(_previous: MagicLinkState, formData: FormData): Promise<MagicLinkState> {
  const rawEmail = formData.get('email')
  const email = typeof rawEmail === 'string' ? rawEmail.slice(0, 254) : ''
  const parsed = emailSchema.safeParse(email)
  if (!parsed.success) {
    return {
      status: 'error',
      field: true,
      error: 'Indique une adresse e-mail valide, par exemple prenom.nom@gmail.com.',
      email,
    }
  }
  const next = safeNextPath(formData.get('next'))

  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data,
      options: { shouldCreateUser: true, emailRedirectTo: callbackUrl(next) },
    })
    if (error) {
      if (isDisplayableOtpError(error)) {
        return {
          status: 'error',
          field: error.code === 'email_address_invalid',
          error: humanizeError(error),
          email: parsed.data,
        }
      }
      // Autres refus (compte bloqué, inscriptions fermées…) : réponse neutre, trace serveur.
      console.error('[entre-deux] Lien magique non envoyé :', error.code ?? error.status)
    }
  } catch (error) {
    if (isNetworkError(error)) return { status: 'error', field: false, error: humanizeError(error), email: parsed.data }
    console.error('[entre-deux] Lien magique impossible :', error)
    return { status: 'error', field: false, error: humanizeError(error), email: parsed.data }
  }

  return { status: 'sent', email: parsed.data }
}
