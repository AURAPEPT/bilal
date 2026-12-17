import 'server-only'

import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { z } from 'zod'
import type { Database } from '@/lib/database.types'
import { APP_ERROR_MESSAGES, GENERIC_ERROR_MESSAGE, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { getSupabaseEnv } from '@/lib/supabase/env'

/*
 * Socle commun des routes /api/v1 (contrat : docs/API_V1.md), appelées par l'appli iPhone.
 *
 * - Authentification par « Authorization: Bearer <access_token Supabase> », vérifié par
 *   Supabase Auth (auth.getUser(token)), jamais en décodant le JWT soi-même.
 * - Client Supabase lié au jeton (RLS de l'utilisateur), sans session persistée ni cookie.
 * - Corps JSON de 16 Kio au plus, validé par un schéma zod strict.
 * - Réponses JSON { ok, data } ou { ok: false, error, message }, jamais mises en cache.
 * - Ces routes sont exclues du proxy (src/proxy.ts) : aucune redirection, aucun cookie.
 */

export const MAX_BODY_BYTES = 16 * 1024

export type ApiErrorCode =
  | 'invalid_request'
  | 'not_authenticated'
  | 'forbidden'
  | 'method_not_allowed'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'invalid_media'
  | 'rate_limited'
  | 'server_error'
  | 'unavailable'

const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  not_authenticated: 401,
  forbidden: 403,
  method_not_allowed: 405,
  payload_too_large: 413,
  unsupported_media_type: 415,
  invalid_media: 422,
  rate_limited: 429,
  server_error: 500,
  unavailable: 503,
}

const INVALID_REQUEST_MESSAGE = 'La demande n’est pas valide. Mets l’appli à jour et réessaie.'

/** Messages par défaut : français, tutoiement, jamais de détail technique. */
const DEFAULT_MESSAGES: Record<ApiErrorCode, string> = {
  invalid_request: INVALID_REQUEST_MESSAGE,
  not_authenticated: SESSION_EXPIRED_MESSAGE,
  forbidden: APP_ERROR_MESSAGES.forbidden,
  method_not_allowed: INVALID_REQUEST_MESSAGE,
  payload_too_large: 'Ta demande est trop volumineuse.',
  unsupported_media_type: INVALID_REQUEST_MESSAGE,
  invalid_media: APP_ERROR_MESSAGES.invalid_media,
  rate_limited: APP_ERROR_MESSAGES.rate_limited,
  server_error: GENERIC_ERROR_MESSAGE,
  unavailable: 'Le service est momentanément indisponible. Réessaie dans un instant.',
}

const BASE_HEADERS: Record<string, string> = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function apiOk<T>(data: T): Response {
  return Response.json({ ok: true, data }, { status: 200, headers: BASE_HEADERS })
}

export function apiError(code: ApiErrorCode, message?: string, headers?: Record<string, string>): Response {
  return Response.json(
    { ok: false, error: code, message: message ?? DEFAULT_MESSAGES[code] },
    { status: STATUS[code], headers: { ...BASE_HEADERS, ...headers } },
  )
}

/** Réponse aux méthodes autres que POST. */
export function methodNotAllowed(): Response {
  return apiError('method_not_allowed', undefined, { Allow: 'POST' })
}

export type ApiAuth = {
  user: User
  /** Client lié au jeton : toutes les requêtes passent par la RLS de l'utilisateur. */
  supabase: SupabaseClient<Database>
}

const BEARER_RE = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/
const MAX_TOKEN_LENGTH = 8192

/** Vérifie le jeton de l'en-tête Authorization. Renvoie une Response d'erreur sinon. */
export async function authenticate(request: Request): Promise<ApiAuth | Response> {
  const header = request.headers.get('authorization') ?? ''
  const match = header.length <= MAX_TOKEN_LENGTH + 7 ? BEARER_RE.exec(header) : null
  if (!match) return apiError('not_authenticated')
  const token = match[1]

  const env = getSupabaseEnv()
  if (!env) return apiError('unavailable')

  const supabase = createClient<Database>(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })

  try {
    const { data, error } = await supabase.auth.getUser(token)
    if (error) {
      // Panne d'Auth (5xx, réseau) : l'appli doit réessayer, pas déconnecter la personne.
      const status = typeof error.status === 'number' ? error.status : 0
      if (status >= 500 || error.name === 'AuthRetryableFetchError') return apiError('unavailable')
      return apiError('not_authenticated')
    }
    if (!data.user) return apiError('not_authenticated')
    return { user: data.user, supabase }
  } catch {
    return apiError('unavailable')
  }
}

type ReadJsonOptions = {
  /** Corps vide accepté (traité comme `{}`), avec ou sans Content-Type. */
  allowEmpty?: boolean
}

/** Lit au plus MAX_BODY_BYTES octets du corps ; `null` si la limite est dépassée. */
async function readLimited(request: Request): Promise<string | null> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks))
}

/** Corps JSON validé par `schema` (zod, strict), ou Response d'erreur (400, 413, 415). */
export async function readJson<S extends z.ZodType>(
  request: Request,
  schema: S,
  options: ReadJsonOptions = {},
): Promise<z.infer<S> | Response> {
  const contentType = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const declared = request.headers.get('content-length')
  const declaredLength = declared === null ? null : Number(declared)

  if (declaredLength !== null && Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return apiError('payload_too_large')
  }
  const emptyByHeader = declaredLength === 0 || (declared === null && !request.body)
  if (!(options.allowEmpty && emptyByHeader && contentType === '') && contentType !== 'application/json') {
    return apiError('unsupported_media_type')
  }

  const text = await readLimited(request)
  if (text === null) return apiError('payload_too_large')

  let value: unknown
  if (text.trim() === '') {
    if (!options.allowEmpty) return apiError('invalid_request')
    value = {}
  } else {
    try {
      value = JSON.parse(text)
    } catch {
      return apiError('invalid_request')
    }
  }

  const parsed = schema.safeParse(value)
  if (!parsed.success) return apiError('invalid_request')
  return parsed.data
}

/**
 * Enveloppe d'une route : toute exception non prévue devient un 500 générique, journalisé
 * sans identifiant ni détail de la requête.
 */
export function withApi(route: string, handler: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      return await handler(request)
    } catch (error) {
      console.error(`[api/v1] ${route} : erreur interne`, error instanceof Error ? error.name : typeof error)
      return apiError('server_error')
    }
  }
}
