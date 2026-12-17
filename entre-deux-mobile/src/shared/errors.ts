/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/errors.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/**
 * Traduction des erreurs (Supabase / Postgres / Storage / Auth / réseau) en messages
 * français humains, prêts à afficher (propriétaire : agent FIL ; importé par tous).
 *
 *   const { error } = await supabase.rpc('block_user', { target })
 *   if (error) return fail(humanizeError(error))
 *
 * Isomorphe (serveur et navigateur), sans dépendance. Ne renvoie JAMAIS de détail
 * technique (message SQL, nom de contrainte, pile d'appel…) : en cas de doute, message
 * générique. Les codes métier sont levés par la base avec `raise exception '<code>'`
 * (SQLSTATE P0001) : voir supabase/migrations/20261204000200_functions.sql.
 */

/** Codes d'erreur métier levés par les RPC et triggers (docs/handoff/BACKEND.md). */
export const APP_ERROR_CODES = [
  'not_authenticated',
  'not_onboarded',
  'account_suspended',
  'invalid_target',
  'not_found',
  'not_friends',
  'invalid_members',
  'too_many_members',
  'invalid_conversation',
  'slug_taken',
  'already_friends',
  'already_requested',
  'request_pending',
  'forbidden',
  'invalid_media',
  'invalid_report',
  'invalid_suspension',
  'invalid_moderator',
  'rate_limited',
  'content_filtered',
] as const

export type AppErrorCode = (typeof APP_ERROR_CODES)[number]

/** Message générique (réseau, serveur, erreur inconnue). */
export const GENERIC_ERROR_MESSAGE = 'Ça n’a pas marché. Vérifie ta connexion et réessaie dans un instant.'
/** Hors ligne / requête qui n'aboutit pas. */
export const NETWORK_ERROR_MESSAGE = 'Connexion impossible. Vérifie ton réseau et réessaie dans un instant.'
/** Session absente ou expirée. */
export const SESSION_EXPIRED_MESSAGE = 'Ta session a expiré. Reconnecte-toi pour continuer.'

/** Messages des codes métier. */
export const APP_ERROR_MESSAGES: Record<AppErrorCode, string> = {
  not_authenticated: SESSION_EXPIRED_MESSAGE,
  not_onboarded: 'Termine d’abord la création de ton profil pour faire ça.',
  account_suspended:
    'Ton compte est suspendu : tu ne peux plus publier pour l’instant. Tu peux toujours lire la décision et télécharger tes données.',
  invalid_target: 'Cette action n’est pas possible sur ce contenu ou cette personne.',
  not_found: 'Ce contenu n’existe pas (ou plus). Il a peut-être été supprimé.',
  not_friends: 'Vous devez être ami·es pour faire ça.',
  invalid_members: 'Choisis entre 2 et 49 ami·es pour créer le groupe.',
  too_many_members: 'Ce groupe est complet : 50 personnes maximum.',
  invalid_conversation: 'Cette conversation n’existe pas (ou plus).',
  slug_taken: 'Cette adresse de groupe est déjà prise. Essaies-en une autre.',
  already_friends: 'Vous êtes déjà ami·es.',
  already_requested: 'Ta demande est déjà envoyée : il ne reste plus qu’à attendre sa réponse.',
  request_pending: 'Cette personne t’a déjà envoyé une demande : va dans tes demandes pour l’accepter.',
  forbidden: 'Tu n’as pas les droits pour faire ça.',
  invalid_media:
    'Ce fichier n’a pas pu être ajouté. Renvoie-le (jusqu’à 4 photos, ou une seule vidéo sans photo).',
  invalid_report: 'Ce signalement n’est pas valide ou a déjà été traité.',
  invalid_suspension: 'Date de suspension invalide : choisis une date dans le futur.',
  invalid_moderator: 'Cette action est réservée à l’équipe de modération.',
  rate_limited: 'Doucement ! Tu vas un peu vite. Réessaie dans une minute.',
  // Filtre automatique (migration 8, règles de la communauté) : neutre, sans citer le terme.
  content_filtered: 'Ton texte contient un terme refusé par nos règles. Reformule-le.',
}

const APP_CODES = new Set<string>(APP_ERROR_CODES)

function isAppErrorCode(value: string): value is AppErrorCode {
  return APP_CODES.has(value)
}

/** Erreurs Supabase Auth (AuthError.code) les plus courantes. */
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  session_not_found: SESSION_EXPIRED_MESSAGE,
  session_expired: SESSION_EXPIRED_MESSAGE,
  refresh_token_not_found: SESSION_EXPIRED_MESSAGE,
  refresh_token_already_used: SESSION_EXPIRED_MESSAGE,
  bad_jwt: SESSION_EXPIRED_MESSAGE,
  no_authorization: SESSION_EXPIRED_MESSAGE,
  user_not_found: 'Ce compte n’existe pas (ou plus).',
  user_banned: 'Ce compte est bloqué. Écris à l’équipe si tu penses que c’est une erreur.',
  over_email_send_rate_limit: 'Trop d’e-mails envoyés. Attends quelques minutes avant de redemander un lien.',
  over_request_rate_limit: 'Trop de tentatives. Attends quelques minutes avant de réessayer.',
  over_sms_send_rate_limit: 'Trop de tentatives. Attends quelques minutes avant de réessayer.',
  email_address_invalid: 'Cette adresse e-mail n’est pas valide. Vérifie-la et réessaie.',
  email_address_not_authorized: 'Impossible d’envoyer un e-mail à cette adresse pour l’instant.',
  otp_expired: 'Ce lien de connexion a expiré ou a déjà servi. Demande-en un nouveau.',
  otp_disabled: 'La connexion par lien e-mail est désactivée pour l’instant.',
  flow_state_expired: 'La connexion a pris trop de temps. Recommence depuis la page de connexion.',
  flow_state_not_found: 'La connexion a été interrompue. Recommence depuis la page de connexion.',
  bad_code_verifier: 'La connexion a été interrompue. Recommence depuis la page de connexion.',
  bad_oauth_callback: 'La connexion avec ce service a échoué. Réessaie.',
  bad_oauth_state: 'La connexion avec ce service a échoué. Réessaie.',
  oauth_provider_not_supported: 'Ce mode de connexion n’est pas disponible pour l’instant.',
  provider_disabled: 'Ce mode de connexion n’est pas disponible pour l’instant.',
  email_provider_disabled: 'La connexion par e-mail n’est pas disponible pour l’instant.',
  signup_disabled: 'Les inscriptions sont fermées pour l’instant.',
  identity_already_exists: 'Ce compte est déjà relié à un autre profil.',
  email_exists: 'Un compte existe déjà avec cette adresse e-mail.',
  user_already_exists: 'Un compte existe déjà avec cette adresse e-mail.',
  validation_failed: 'Certaines informations ne sont pas valides. Vérifie-les et réessaie.',
  request_timeout: 'Le service met trop de temps à répondre. Réessaie dans un instant.',
  unexpected_failure: GENERIC_ERROR_MESSAGE,
}

/** SQLSTATE Postgres (et codes PostgREST) → message. */
const SQLSTATE_MESSAGES: Record<string, string> = {
  // RLS ou privilège refusé : contenu invisible, compte suspendu, pas membre…
  '42501': 'Tu n’as pas les droits pour faire ça (ou ce contenu n’est plus accessible).',
  // Doublon : déjà aimé, déjà intéressé·e, déjà signalé…
  '23505': 'C’est déjà fait.',
  // Contrainte CHECK : longueur, format…
  '23514': 'Certaines informations ne respectent pas le format attendu. Vérifie-les et réessaie.',
  '23502': 'Il manque une information obligatoire.',
  // Clé étrangère : le contenu visé a disparu entre-temps.
  '23503': 'Ce contenu n’existe plus. Il a peut-être été supprimé.',
  // Valeur mal formée (uuid, date, enum…).
  '22P02': 'Ce lien ou cette valeur n’est pas valide.',
  '22001': 'Ce texte est trop long.',
  '22007': 'Cette date n’est pas valide.',
  '22008': 'Cette date n’est pas valide.',
  '22023': 'Une des valeurs envoyées n’est pas valide.',
  // Délai dépassé côté base.
  '57014': 'Le serveur met trop de temps à répondre. Réessaie dans un instant.',
  // Conflits de concurrence : un nouvel essai suffit en général.
  '40001': 'Plusieurs actions se sont croisées. Réessaie.',
  '40P01': 'Plusieurs actions se sont croisées. Réessaie.',
  // PostgREST
  PGRST116: 'Ce contenu n’existe pas (ou plus).',
  PGRST301: SESSION_EXPIRED_MESSAGE,
  PGRST302: SESSION_EXPIRED_MESSAGE,
  PGRST303: SESSION_EXPIRED_MESSAGE,
}

type ErrorLike = {
  message?: unknown
  code?: unknown
  status?: unknown
  statusCode?: unknown
  name?: unknown
  error?: unknown
  details?: unknown
  hint?: unknown
}

function asErrorLike(value: unknown): ErrorLike | null {
  return typeof value === 'object' && value !== null ? (value as ErrorLike) : null
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
}

/** Cherche un code métier connu dans un texte (message exact, ou mot isolé dans le texte). */
function findAppCode(text: string): AppErrorCode | null {
  const trimmed = text.trim()
  if (isAppErrorCode(trimmed)) return trimmed
  // « ERROR: rate_limited », « rate_limited (P0001) »…
  for (const code of APP_ERROR_CODES) {
    if (new RegExp(`(^|[^a-z_])${code}([^a-z_]|$)`).test(trimmed)) return code
  }
  return null
}

function isNetworkMessage(text: string): boolean {
  const t = text.toLowerCase()
  return (
    t.includes('failed to fetch') ||
    t.includes('fetch failed') ||
    t.includes('networkerror') ||
    t.includes('network error') ||
    t.includes('network request failed') ||
    t.includes('load failed') || // Safari
    t.includes('err_internet_disconnected') ||
    t.includes('err_network') ||
    t.includes('econnrefused') ||
    t.includes('econnreset') ||
    t.includes('enotfound') ||
    t.includes('etimedout') ||
    t.includes('socket hang up') ||
    t.includes('the internet connection appears to be offline')
  )
}

/** Erreur réseau / hors ligne ? (utile pour proposer « Réessayer »). */
export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const e = asErrorLike(error)
  if (!e) return typeof error === 'string' && isNetworkMessage(error)
  const name = str(e.name)
  if (name === 'AbortError' || name === 'TimeoutError') return true
  return isNetworkMessage(str(e.message)) || (name === 'TypeError' && str(e.message).toLowerCase().includes('fetch'))
}

/** Message selon un statut HTTP (Storage, PostgREST, Auth). */
function messageFromStatus(status: number): string | null {
  if (status === 401) return SESSION_EXPIRED_MESSAGE
  if (status === 403) return SQLSTATE_MESSAGES['42501']
  if (status === 404) return 'Ce contenu n’existe pas (ou plus).'
  if (status === 409) return 'C’est déjà fait.'
  if (status === 413) return 'Ce fichier est trop lourd.'
  if (status === 415) return 'Ce format de fichier n’est pas accepté.'
  if (status === 429) return APP_ERROR_MESSAGES.rate_limited
  if (status === 408 || status === 504) return 'Le serveur met trop de temps à répondre. Réessaie dans un instant.'
  if (status >= 500) return GENERIC_ERROR_MESSAGE
  return null
}

/** Messages libres connus (Storage, Auth, Next) quand il n'y a pas de code exploitable. */
function messageFromText(text: string): string | null {
  const t = text.toLowerCase()
  if (!t) return null
  if (t.includes('row-level security') || t.includes('permission denied')) return SQLSTATE_MESSAGES['42501']
  if (t.includes('jwt expired') || t.includes('invalid jwt') || t.includes('auth session missing')) {
    return SESSION_EXPIRED_MESSAGE
  }
  if (t.includes('duplicate key') || t.includes('already exists')) return SQLSTATE_MESSAGES['23505']
  if (t.includes('payload too large') || t.includes('exceeded the maximum allowed size')) {
    return 'Ce fichier est trop lourd.'
  }
  if (t.includes('mime type') && t.includes('not supported')) return 'Ce format de fichier n’est pas accepté.'
  if (t.includes('object not found') || t.includes('bucket not found')) return 'Ce fichier n’existe pas (ou plus).'
  if (t.includes('invalid input syntax for type uuid')) return SQLSTATE_MESSAGES['22P02']
  if (t.includes('violates check constraint')) return SQLSTATE_MESSAGES['23514']
  if (t.includes('violates foreign key constraint')) return SQLSTATE_MESSAGES['23503']
  if (t.includes('statement timeout') || t.includes('timed out') || t.includes('timeout')) {
    return 'Le serveur met trop de temps à répondre. Réessaie dans un instant.'
  }
  // Action serveur introuvable : l'appli a été redéployée pendant que la page était ouverte.
  if (t.includes('failed to find server action') || t.includes('server action') && t.includes('not found')) {
    return 'L’appli vient d’être mise à jour. Recharge la page et réessaie.'
  }
  if (t.includes('invalid login credentials')) return 'Identifiants incorrects.'
  if (t.includes('email not confirmed')) return 'Confirme d’abord ton adresse e-mail (regarde dans ta boîte de réception).'
  if (t.includes('email rate limit exceeded')) return AUTH_ERROR_MESSAGES.over_email_send_rate_limit
  return null
}

/**
 * Transforme n'importe quelle erreur en message français humain (jamais de détail technique).
 *
 * Accepte : PostgrestError ({ code, message, details, hint }), AuthError ({ code, status }),
 * StorageError ({ message, statusCode }), Error, chaîne (code métier ou message), ou inconnu.
 *
 * Les chaînes qui ne sont pas des codes connus sont considérées comme techniques et
 * remplacées par le message générique (on n'affiche pas un message SQL par accident).
 */
export function humanizeError(error: unknown): string {
  if (error === null || error === undefined) return GENERIC_ERROR_MESSAGE

  if (typeof error === 'string') {
    const code = findAppCode(error)
    if (code) return APP_ERROR_MESSAGES[code]
    if (isNetworkMessage(error)) return NETWORK_ERROR_MESSAGE
    return AUTH_ERROR_MESSAGES[error] ?? SQLSTATE_MESSAGES[error] ?? messageFromText(error) ?? GENERIC_ERROR_MESSAGE
  }

  const e = asErrorLike(error)
  if (!e) return GENERIC_ERROR_MESSAGE

  const message = str(e.message)
  const code = str(e.code)

  // 1. Code métier levé par la base (P0001 : le message EST le code).
  const appCode = findAppCode(message) ?? (isAppErrorCode(code) ? code : null)
  if (appCode) return APP_ERROR_MESSAGES[appCode]

  // 2. Réseau / hors ligne / requête annulée.
  if (isNetworkError(error)) return NETWORK_ERROR_MESSAGE

  // 3. Codes Auth puis SQLSTATE / PostgREST.
  if (code && AUTH_ERROR_MESSAGES[code]) return AUTH_ERROR_MESSAGES[code]
  if (code && SQLSTATE_MESSAGES[code]) return SQLSTATE_MESSAGES[code]

  // 4. Messages libres reconnus (Storage, Auth, Next).
  const fromText = messageFromText(message)
  if (fromText) return fromText

  // 5. Statut HTTP (Storage : statusCode en chaîne, Auth : status en nombre).
  const status = Number(str(e.status) || str(e.statusCode))
  if (Number.isFinite(status) && status > 0) {
    const fromStatus = messageFromStatus(status)
    if (fromStatus) return fromStatus
  }

  // 6. Erreur imbriquée ({ error: … }).
  if (e.error && e.error !== error) return humanizeError(e.error)

  return GENERIC_ERROR_MESSAGE
}

/** Code métier contenu dans une erreur, s'il y en a un (pour un traitement spécifique). */
export function errorCode(error: unknown): AppErrorCode | null {
  if (typeof error === 'string') return findAppCode(error)
  const e = asErrorLike(error)
  if (!e) return null
  const code = str(e.code)
  return findAppCode(str(e.message)) ?? (isAppErrorCode(code) ? code : null)
}
