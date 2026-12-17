import 'server-only'

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/*
 * Jeton du formulaire public /signaler : « horodatage.nonce.signature », signé par HMAC (clé
 * dérivée de la clé service_role, jamais envoyée au client).
 *   - horodatage : refuse un envoi trop rapide (délai minimal de remplissage) ou trop ancien ;
 *   - nonce : identifiant aléatoire du formulaire affiché, enregistré avec la notice
 *     (public_notices.form_nonce, unique) : un même formulaire ne peut être envoyé qu'une fois.
 * Complète le champ « pot de miel » et les limites en base (globale, par e-mail, par
 * connexion). Pas de captcha tiers (CSP).
 *
 * L'empreinte de connexion (requesterHash) est un HMAC de l'adresse IP : l'IP n'est jamais
 * enregistrée en clair, et l'empreinte n'est gardée que le temps de la limite (24 h).
 */

/** Délai minimal entre l'affichage du formulaire et l'envoi. */
export const NOTICE_MIN_FILL_MS = 4_000
/** Durée de validité d'un formulaire affiché. */
export const NOTICE_MAX_AGE_MS = 24 * 60 * 60 * 1000

const NONCE_PATTERN = /^[A-Za-z0-9_-]{24}$/

function derivedKey(label: string): Buffer | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) return null
  return createHmac('sha256', secret).update(label).digest()
}

function sign(key: Buffer, payload: string): string {
  return createHmac('sha256', key).update(payload).digest('base64url')
}

/** Jeton pour un formulaire affiché à l'instant `now` (nonce aléatoire neuf). */
export function createNoticeFormToken(now: number): string {
  const timestamp = String(Math.floor(now))
  const nonce = randomBytes(18).toString('base64url')
  const key = derivedKey('entre-deux:notice-form-token:v2')
  return key ? `${timestamp}.${nonce}.${sign(key, `${timestamp}.${nonce}`)}` : `${timestamp}.${nonce}.`
}

export type NoticeTokenCheck =
  | { status: 'ok'; nonce: string }
  | { status: 'too_fast'; nonce?: never }
  | { status: 'expired'; nonce?: never }
  | { status: 'invalid'; nonce?: never }

export function checkNoticeFormToken(token: unknown, now: number): NoticeTokenCheck {
  if (typeof token !== 'string' || token.length > 200) return { status: 'invalid' }
  const [timestamp, nonce, signature, extra] = token.split('.')
  if (extra !== undefined || !timestamp || !/^\d{10,16}$/.test(timestamp)) return { status: 'invalid' }
  if (!nonce || !NONCE_PATTERN.test(nonce) || !signature) return { status: 'invalid' }
  const key = derivedKey('entre-deux:notice-form-token:v2')
  if (!key) return { status: 'invalid' }
  const expected = Buffer.from(sign(key, `${timestamp}.${nonce}`))
  const received = Buffer.from(signature)
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return { status: 'invalid' }
  const elapsed = now - Number(timestamp)
  if (elapsed < NOTICE_MIN_FILL_MS) return { status: 'too_fast' }
  if (elapsed > NOTICE_MAX_AGE_MS) return { status: 'expired' }
  return { status: 'ok', nonce }
}

/** Jeton pour un formulaire affiché maintenant (lit l'horloge : à appeler hors rendu pur). */
export function issueNoticeFormToken(): string {
  return createNoticeFormToken(Date.now())
}

/**
 * Empreinte de la connexion qui envoie le formulaire (HMAC de l'adresse IP), pour la limite
 * « 5 notices par connexion et par 24 h » en base. Null si l'IP est inconnue (aucune limite
 * par connexion alors ; la limite globale et la limite par e-mail s'appliquent toujours).
 *
 * L'IP vient de l'hébergeur : Vercel réécrit `x-forwarded-for` « pour empêcher l'usurpation
 * d'IP » (https://vercel.com/docs/headers/request-headers), d'où sa priorité ; `x-real-ip` ne
 * sert qu'à défaut. Hors Vercel, `next start` ne pose `x-forwarded-for` que s'il est absent :
 * derrière un autre proxy, vérifier qu'il écrase cet en-tête, sinon la limite est contournable.
 */
export function requesterHash(requestHeaders: Headers): string | null {
  const forwarded = requestHeaders.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = (forwarded || requestHeaders.get('x-real-ip')?.trim() || '').toLowerCase()
  if (!ip || ip.length > 64 || !/^[0-9a-f.:]+$/.test(ip)) return null
  const key = derivedKey('entre-deux:notice-requester:v1')
  return key ? sign(key, ip) : null
}
