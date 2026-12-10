/**
 * Client typé des routes `/api/v1` du site (contrat : ../entre-deux-app/docs/API_V1.md).
 *
 *   const media = await api.verifyMedia({ bucket: 'post-media', paths, expected })
 *   await api.deleteAccount({ confirmation: username, appleAuthorizationCode })
 *   await api.recordActivity()
 *
 * - Jeton : `Authorization: Bearer <access_token Supabase>` de la session en cours.
 * - 401 : la session est rafraîchie puis la requête est rejouée UNE fois.
 * - Délai maximal par essai (TIMEOUT_MS), puis erreur « le serveur met trop de temps ».
 * - Toute erreur est une `ApiError` `{ code, message, status }` ; `message` est en français,
 *   affichable tel quel (celui du serveur, sinon `humanizeError`).
 */
import {
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
  humanizeError,
  isNetworkError,
} from '@/shared/errors'
import type { MediaBucket, MediaKind } from '@/shared/media-limits'

/** Codes d'erreur du contrat (§1) + erreurs côté appli (réseau, délai, réponse illisible). */
export type ApiErrorCode =
  | 'invalid_request'
  | 'not_authenticated'
  | 'forbidden'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'invalid_media'
  | 'rate_limited'
  | 'server_error'
  | 'unavailable'
  | 'network_error'
  | 'timeout'
  | 'invalid_response'

const SERVER_CODES: ReadonlySet<string> = new Set([
  'invalid_request',
  'not_authenticated',
  'forbidden',
  'payload_too_large',
  'unsupported_media_type',
  'invalid_media',
  'rate_limited',
  'server_error',
  'unavailable',
])

export const TIMEOUT_MESSAGE = 'Le serveur met trop de temps à répondre. Réessaie dans un instant.'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  /** Statut HTTP (0 si la requête n'a pas abouti). */
  readonly status: number

  constructor(code: ApiErrorCode, message: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }

  /** Vrai si réessayer plus tard peut réussir (réseau, délai, serveur indisponible). */
  get retryable(): boolean {
    return (
      this.code === 'network_error' ||
      this.code === 'timeout' ||
      this.code === 'server_error' ||
      this.code === 'unavailable'
    )
  }
}

/* ---------- Types du contrat ---------- */

export type VerifyMediaInput = {
  bucket: MediaBucket
  /** 1 à 4 chemins (`post-media`), 1 seul pour `avatars` et `message-media`. */
  paths: string[]
  /** Un type par chemin, dans le même ordre. */
  expected: MediaKind[]
}

export type VerifiedMedia = { path: string; kind: MediaKind; mime: string }

export type DeleteAccountInput = {
  /** Pseudo exact du compte. */
  confirmation: string
  /** Code d'autorisation obtenu par une nouvelle connexion Apple juste avant (comptes Apple). */
  appleAuthorizationCode?: string
}

export type ApiClient = {
  verifyMedia(input: VerifyMediaInput): Promise<VerifiedMedia[]>
  deleteAccount(input: DeleteAccountInput): Promise<{ deleted: true }>
  recordActivity(): Promise<{ recorded: boolean }>
}

export type ApiClientDeps = {
  /** Adresse du site, sans « / » final (EXPO_PUBLIC_SITE_URL). */
  baseUrl: string
  /** Jeton d'accès de la session en cours, ou null. */
  getAccessToken: () => Promise<string | null>
  /** Rafraîchit la session ; renvoie le nouveau jeton, ou null si la session est perdue. */
  refreshAccessToken: () => Promise<string | null>
  fetch?: typeof fetch
  /** Délai maximal d'un essai, en millisecondes. */
  timeoutMs?: number
}

export const TIMEOUT_MS = 20_000

/* ---------- Transport ---------- */

function errorFromStatus(status: number): ApiErrorCode {
  if (status === 400) return 'invalid_request'
  if (status === 401) return 'not_authenticated'
  if (status === 403) return 'forbidden'
  if (status === 413) return 'payload_too_large'
  if (status === 415) return 'unsupported_media_type'
  if (status === 422) return 'invalid_media'
  if (status === 429) return 'rate_limited'
  if (status === 503) return 'unavailable'
  return 'server_error'
}

type Envelope<T> = { ok: true; data: T } | { ok: false; error?: unknown; message?: unknown }

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return typeof value === 'object' && value !== null && typeof (value as { ok?: unknown }).ok === 'boolean'
}

export function createApiClient(deps: ApiClientDeps): ApiClient {
  const doFetch = deps.fetch ?? fetch
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS

  async function send(path: string, body: unknown, token: string): Promise<Response> {
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    try {
      return await doFetch(`${deps.baseUrl}/api/v1${path}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (error) {
      if (timedOut) throw new ApiError('timeout', TIMEOUT_MESSAGE)
      if (isNetworkError(error)) throw new ApiError('network_error', NETWORK_ERROR_MESSAGE)
      throw new ApiError('network_error', NETWORK_ERROR_MESSAGE)
    } finally {
      clearTimeout(timer)
    }
  }

  async function post<T>(path: string, body: unknown): Promise<T> {
    let token = await deps.getAccessToken()
    if (!token) throw new ApiError('not_authenticated', SESSION_EXPIRED_MESSAGE, 401)

    let response = await send(path, body, token)
    if (response.status === 401) {
      token = await deps.refreshAccessToken().catch(() => null)
      if (!token) throw new ApiError('not_authenticated', SESSION_EXPIRED_MESSAGE, 401)
      response = await send(path, body, token)
    }

    let payload: unknown = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }

    if (response.ok && isEnvelope(payload) && payload.ok) return payload.data as T
    if (response.ok) throw new ApiError('invalid_response', GENERIC_ERROR_MESSAGE, response.status)

    const serverCode = isEnvelope(payload) && !payload.ok && typeof payload.error === 'string' ? payload.error : ''
    const code: ApiErrorCode = SERVER_CODES.has(serverCode) ? (serverCode as ApiErrorCode) : errorFromStatus(response.status)
    const serverMessage = isEnvelope(payload) && !payload.ok && typeof payload.message === 'string' ? payload.message.trim() : ''
    const message =
      serverMessage ||
      (code === 'not_authenticated' ? SESSION_EXPIRED_MESSAGE : humanizeError({ status: response.status }))
    throw new ApiError(code, message, response.status)
  }

  return {
    async verifyMedia(input) {
      const data = await post<{ media: VerifiedMedia[] }>('/media/verify', input)
      return data.media
    },
    deleteAccount(input) {
      const body: DeleteAccountInput = { confirmation: input.confirmation }
      if (input.appleAuthorizationCode) body.appleAuthorizationCode = input.appleAuthorizationCode
      return post<{ deleted: true }>('/account/delete', body)
    },
    recordActivity() {
      return post<{ recorded: boolean }>('/activity', {})
    },
  }
}

/* ---------- Client de l'appli ---------- */

let appClient: ApiClient | null = null

function getAppClient(): ApiClient {
  if (!appClient) {
    // Import différé : les tests de ce module n'ont pas à charger Supabase.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { supabase } = require('./supabase') as typeof import('./supabase')
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getEnv } = require('./env') as typeof import('./env')
    appClient = createApiClient({
      baseUrl: getEnv().siteUrl,
      getAccessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
      refreshAccessToken: async () => {
        const { data, error } = await supabase.auth.refreshSession()
        return error ? null : (data.session?.access_token ?? null)
      },
    })
  }
  return appClient
}

/** Client de l'appli (session Supabase en cours, EXPO_PUBLIC_SITE_URL). */
export const api: ApiClient = {
  verifyMedia: (input) => getAppClient().verifyMedia(input),
  deleteAccount: (input) => getAppClient().deleteAccount(input),
  recordActivity: () => getAppClient().recordActivity(),
}
