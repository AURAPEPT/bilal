import { createPrivateKey, sign } from 'node:crypto'

/*
 * Révocation « Se connecter avec Apple » à la suppression d'un compte (sans dépendance).
 *
 * Sources (documentation Apple lue le 06/12/2026) :
 * - « Revoke tokens » : POST https://appleid.apple.com/auth/revoke, corps
 *   application/x-www-form-urlencoded : client_id, client_secret, token, token_type_hint
 *   (refresh_token | access_token) ; réponse 200 sans corps. « If you don't have either
 *   token for the user, you can generate tokens when validating an authorization code. »
 * - « Generate and validate tokens » : POST https://appleid.apple.com/auth/token avec
 *   client_id, client_secret, code (usage unique, valable 5 minutes),
 *   grant_type=authorization_code ; redirect_uri seulement s'il figurait dans la demande
 *   d'autorisation initiale (pas le cas d'une connexion native sur iPhone). Réponse :
 *   access_token, refresh_token, id_token.
 * - « Creating a client secret » : JWT ES256, en-tête { alg: "ES256", kid: <Key ID> },
 *   charge { iss: <Team ID>, iat, exp (≤ 15777000 s, 6 mois), aud: "https://appleid.apple.com",
 *   sub: <client_id> }.
 *
 * Module pur (aucune variable d'environnement lue ici) : origine et fetch injectables pour
 * les tests (e2e/v1/apple.spec.ts). Configuration : src/lib/account/apple.ts.
 */

export const APPLE_ID_ORIGIN = 'https://appleid.apple.com'

export type AppleCredentials = {
  /** Team ID (10 caractères). */
  teamId: string
  /** Key ID de la clé « Sign in with Apple » (.p8). */
  keyId: string
  /** Clé privée PKCS#8 (contenu du .p8, PEM ; « \n » littéraux acceptés). */
  privateKey: string
  /** App ID (bundle ID) et/ou Services ID, essayés dans l'ordre. */
  clientIds: readonly string[]
}

export type AppleRevokeOutcome =
  /** Jeton révoqué auprès d'Apple. */
  | 'revoked'
  /** Code accepté, mais pour un autre identifiant Apple que celui du compte : rien n'est révoqué. */
  | 'mismatch'
  /** Code refusé par tous les client_id, ou erreur réseau / Apple. */
  | 'failed'

const base64url = (input: Buffer | string) => Buffer.from(input).toString('base64url')

function pemFromEnv(value: string): string {
  const text = value.replace(/\\n/g, '\n').trim()
  if (text.includes('-----BEGIN')) return text
  // Contenu base64 seul (sans en-têtes) : on reconstitue le PEM PKCS#8.
  const body = text.replace(/\s+/g, '').match(/.{1,64}/g)?.join('\n') ?? ''
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`
}

/** Secret client (JWT ES256 signé avec node:crypto, signature brute r||s : ieee-p1363). */
export function createAppleClientSecret(
  credentials: Pick<AppleCredentials, 'teamId' | 'keyId' | 'privateKey'>,
  clientId: string,
  options: { now?: number; ttlSeconds?: number } = {},
): string {
  const iat = Math.floor((options.now ?? Date.now()) / 1000)
  const ttl = Math.min(Math.max(options.ttlSeconds ?? 300, 60), 15_777_000)
  const header = { alg: 'ES256', kid: credentials.keyId }
  const payload = { iss: credentials.teamId, iat, exp: iat + ttl, aud: APPLE_ID_ORIGIN, sub: clientId }
  const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const key = createPrivateKey(pemFromEnv(credentials.privateKey))
  const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' })
  return `${input}.${base64url(signature)}`
}

/** Charge utile d'un JWT, sans vérifier la signature (id_token reçu directement d'Apple en HTTPS). */
function jwtPayload(token: unknown): Record<string, unknown> | null {
  if (typeof token !== 'string') return null
  const part = token.split('.')[1]
  if (!part) return null
  try {
    const value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

type RevokeOptions = {
  credentials: AppleCredentials
  /** Code d'autorisation obtenu par l'appli juste avant la suppression. */
  authorizationCode: string
  /** Identifiant Apple (« sub ») lié au compte supprimé : seul ce compte Apple est révoqué. */
  expectedSub: string
  origin?: string
  fetchImpl?: typeof fetch
  /** Délai maximal de chaque requête vers Apple (ms). */
  timeoutMs?: number
  now?: number
}

async function postForm(
  fetchImpl: typeof fetch,
  url: string,
  form: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  return fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  })
}

/**
 * Échange le code d'autorisation (/auth/token) puis révoque le jeton obtenu (/auth/revoke).
 * Ne lève jamais : renvoie le résultat, à journaliser sans identifiant.
 */
export async function revokeAppleAuthorization(options: RevokeOptions): Promise<AppleRevokeOutcome> {
  const origin = (options.origin ?? APPLE_ID_ORIGIN).replace(/\/+$/, '')
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 5000

  for (const clientId of options.credentials.clientIds) {
    try {
      const clientSecret = createAppleClientSecret(options.credentials, clientId, { now: options.now })
      const tokenResponse = await postForm(
        fetchImpl,
        `${origin}/auth/token`,
        {
          client_id: clientId,
          client_secret: clientSecret,
          code: options.authorizationCode,
          grant_type: 'authorization_code',
        },
        timeoutMs,
      )
      // Code émis pour un autre client_id (appli / Services ID) : on essaie le suivant.
      if (!tokenResponse.ok) continue
      const tokens = (await tokenResponse.json().catch(() => null)) as Record<string, unknown> | null
      if (!tokens) return 'failed'

      if (jwtPayload(tokens.id_token)?.sub !== options.expectedSub) return 'mismatch'

      const refreshToken = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : null
      const accessToken = typeof tokens.access_token === 'string' ? tokens.access_token : null
      const token = refreshToken ?? accessToken
      if (!token) return 'failed'

      const revokeResponse = await postForm(
        fetchImpl,
        `${origin}/auth/revoke`,
        {
          client_id: clientId,
          client_secret: clientSecret,
          token,
          token_type_hint: refreshToken ? 'refresh_token' : 'access_token',
        },
        timeoutMs,
      )
      return revokeResponse.ok ? 'revoked' : 'failed'
    } catch {
      return 'failed'
    }
  }
  return 'failed'
}
