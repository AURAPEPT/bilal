import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'

/*
 * Jeton anti-robot du formulaire public /signaler : horodatage du rendu signé par HMAC (clé
 * dérivée de la clé service_role, jamais envoyée au client). Permet de refuser un envoi trop
 * rapide (délai minimal de remplissage) ou un horodatage falsifié. Complète le champ « pot de
 * miel » et la limite globale en base (300 notices / 24 h). Pas de captcha tiers (CSP).
 */

/** Délai minimal entre l'affichage du formulaire et l'envoi. */
export const NOTICE_MIN_FILL_MS = 4_000
/** Durée de validité d'un formulaire affiché. */
export const NOTICE_MAX_AGE_MS = 24 * 60 * 60 * 1000

function signingKey(): Buffer | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) return null
  return createHmac('sha256', secret).update('entre-deux:notice-form-token:v1').digest()
}

function sign(key: Buffer, timestamp: string): string {
  return createHmac('sha256', key).update(timestamp).digest('base64url')
}

/** Jeton « horodatage.signature » (à appeler pendant une requête : lit l'horloge). */
export function createNoticeFormToken(now: number): string {
  const timestamp = String(Math.floor(now))
  const key = signingKey()
  return key ? `${timestamp}.${sign(key, timestamp)}` : `${timestamp}.`
}

export type NoticeTokenCheck = 'ok' | 'too_fast' | 'expired' | 'invalid'

export function checkNoticeFormToken(token: unknown, now: number): NoticeTokenCheck {
  if (typeof token !== 'string' || token.length > 200) return 'invalid'
  const [timestamp, signature] = token.split('.')
  if (!timestamp || !/^\d{10,16}$/.test(timestamp) || !signature) return 'invalid'
  const key = signingKey()
  if (!key) return 'invalid'
  const expected = Buffer.from(sign(key, timestamp))
  const received = Buffer.from(signature)
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return 'invalid'
  const elapsed = now - Number(timestamp)
  if (elapsed < NOTICE_MIN_FILL_MS) return 'too_fast'
  if (elapsed > NOTICE_MAX_AGE_MS) return 'expired'
  return 'ok'
}

/** Jeton pour un formulaire affiché maintenant (lit l'horloge : à appeler hors rendu pur). */
export function issueNoticeFormToken(): string {
  return createNoticeFormToken(Date.now())
}
