/**
 * Connexion par code reçu par e-mail (Supabase OTP) :
 *   1. `sendEmailCode(email)` → `signInWithOtp({ email, options: { shouldCreateUser: true } })`
 *   2. `verifyEmailCode(email, code)` → `verifyOtp({ email, token, type: 'email' })`
 *
 * Comme sur le site, la réponse à l'envoi est NEUTRE : on ne dit jamais si une adresse a déjà un
 * compte. Seules les erreurs qui ne révèlent rien (débit, adresse invalide, panne) s'affichent.
 * Le modèle d'e-mail Supabase doit contenir `{{ .Token }}` (agent API-MOBILE, docs/SETUP.md).
 */
import { z } from 'zod'
import { humanizeError, isNetworkError, NETWORK_ERROR_MESSAGE } from '@/shared/errors'
import { supabase } from '../supabase'

/** Longueur du code envoyé par Supabase (réglage par défaut du projet). */
export const OTP_LENGTH = 6

/** Délai avant de pouvoir redemander un code (Supabase limite les envois rapprochés). */
export const OTP_RESEND_DELAY_SECONDS = 60

export const EMAIL_FIELD_ERROR = 'Indique une adresse e-mail valide, par exemple prenom.nom@gmail.com.'
export const CODE_FIELD_ERROR = `Le code fait ${OTP_LENGTH} chiffres.`
export const CODE_INVALID_MESSAGE = 'Ce code n’est pas le bon, ou il a expiré. Vérifie-le, ou demande un nouveau code.'
const EMAIL_RATE_LIMIT_MESSAGE = 'Trop d’e-mails envoyés. Attends quelques minutes avant de redemander un code.'

/** Même règle que le site (src/lib/actions/auth.ts). */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email())

export type OtpResult = { ok: true; email: string } | { ok: false; message: string; field: boolean }

type AuthErrorLike = { status?: number; code?: string }

/** Erreurs affichables sans rien révéler de l'existence d'un compte (identique au site). */
export function isDisplayableOtpError(error: AuthErrorLike): boolean {
  if (error.status === 429) return true
  if (error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit') return true
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return true
  return typeof error.status === 'number' && error.status >= 500
}

export async function sendEmailCode(rawEmail: string): Promise<OtpResult> {
  const parsed = emailSchema.safeParse(rawEmail.slice(0, 254))
  if (!parsed.success) return { ok: false, message: EMAIL_FIELD_ERROR, field: true }
  const email = parsed.data
  try {
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
    if (error && isDisplayableOtpError(error)) {
      if (error.code === 'over_email_send_rate_limit') return { ok: false, message: EMAIL_RATE_LIMIT_MESSAGE, field: false }
      return { ok: false, message: humanizeError(error), field: error.code === 'email_address_invalid' }
    }
    // Autres refus : réponse neutre (on passe à l'écran du code comme si de rien n'était).
    return { ok: true, email }
  } catch (error) {
    return { ok: false, message: isNetworkError(error) ? NETWORK_ERROR_MESSAGE : humanizeError(error), field: false }
  }
}

/** Garde les chiffres seulement (collage depuis l'e-mail, espaces…). */
export function normalizeCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, OTP_LENGTH)
}

export async function verifyEmailCode(email: string, rawCode: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const token = normalizeCode(rawCode)
  if (token.length !== OTP_LENGTH) return { ok: false, message: CODE_FIELD_ERROR }
  try {
    const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
    if (!error) return { ok: true }
    if (error.code === 'otp_expired' || error.status === 403 || error.status === 401) {
      return { ok: false, message: CODE_INVALID_MESSAGE }
    }
    return { ok: false, message: humanizeError(error) }
  } catch (error) {
    return { ok: false, message: isNetworkError(error) ? NETWORK_ERROR_MESSAGE : humanizeError(error) }
  }
}
