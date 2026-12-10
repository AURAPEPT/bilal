import { describe, expect, it, jest } from '@jest/globals'
import { ApiError, TIMEOUT_MESSAGE, createApiClient, type ApiClientDeps } from '../api'

// Le client de l'appli (session Supabase) n'est pas utilisé ici : on teste le transport seul.
jest.mock('../supabase', () => ({ supabase: {} }))

const BASE = 'https://entre-deux.test'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function setup(responses: (Response | Error)[], overrides: Partial<ApiClientDeps> = {}) {
  const fetchMock = jest.fn(async () => {
    const next = responses.shift()
    if (!next) throw new Error('aucune réponse prévue')
    if (next instanceof Error) throw next
    return next
  })
  const refreshAccessToken = jest.fn(async () => 'jeton-2')
  const client = createApiClient({
    baseUrl: BASE,
    getAccessToken: async () => 'jeton-1',
    refreshAccessToken,
    fetch: fetchMock as unknown as typeof fetch,
    ...overrides,
  })
  return { client, fetchMock, refreshAccessToken }
}

const media = [{ path: 'a/b.jpg', kind: 'image', mime: 'image/jpeg' }]
const input = { bucket: 'post-media' as const, paths: ['a/b.jpg'], expected: ['image' as const] }

describe('createApiClient', () => {
  it('envoie un POST JSON avec le jeton Bearer et renvoie les données', async () => {
    const { client, fetchMock } = setup([json(200, { ok: true, data: { media } })])
    await expect(client.verifyMedia(input)).resolves.toEqual(media)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`${BASE}/api/v1/media/verify`)
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jeton-1')
    expect(JSON.parse(init.body as string)).toEqual(input)
  })

  it('sur 401 : rafraîchit la session et rejoue la requête une seule fois', async () => {
    const { client, fetchMock, refreshAccessToken } = setup([
      json(401, { ok: false, error: 'not_authenticated', message: 'Session expirée.' }),
      json(200, { ok: true, data: { recorded: true } }),
    ])
    await expect(client.recordActivity()).resolves.toEqual({ recorded: true })
    expect(refreshAccessToken).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, retry] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect((retry.headers as Record<string, string>).Authorization).toBe('Bearer jeton-2')
  })

  it('ne rejoue pas une deuxième fois si le serveur refuse encore', async () => {
    const { client, fetchMock } = setup([
      json(401, { ok: false, error: 'not_authenticated', message: 'Reconnecte-toi.' }),
      json(401, { ok: false, error: 'not_authenticated', message: 'Reconnecte-toi.' }),
    ])
    await expect(client.recordActivity()).rejects.toMatchObject({ code: 'not_authenticated', status: 401, message: 'Reconnecte-toi.' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('renvoie une erreur typée { code, message } avec le message du serveur', async () => {
    const { client } = setup([json(422, { ok: false, error: 'invalid_media', message: 'Ce fichier n’est pas une image valide.' })])
    const error = await client.verifyMedia(input).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: 'invalid_media', status: 422, message: 'Ce fichier n’est pas une image valide.', retryable: false })
  })

  it('déduit le code du statut si la réponse n’est pas au format du contrat', async () => {
    const { client } = setup([new Response('<html>oups</html>', { status: 503 })])
    const error = (await client.recordActivity().catch((e: unknown) => e)) as ApiError
    expect(error.code).toBe('unavailable')
    expect(error.retryable).toBe(true)
    expect(error.message.length).toBeGreaterThan(0)
  })

  it('signale une réponse 200 illisible', async () => {
    const { client } = setup([new Response('pas du json', { status: 200 })])
    await expect(client.recordActivity()).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('refuse sans session, sans appeler le serveur', async () => {
    const { client, fetchMock } = setup([], { getAccessToken: async () => null })
    await expect(client.recordActivity()).rejects.toMatchObject({ code: 'not_authenticated', status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('erreur réseau → network_error', async () => {
    const { client } = setup([new TypeError('Network request failed')])
    await expect(client.recordActivity()).rejects.toMatchObject({ code: 'network_error', retryable: true })
  })

  it('délai dépassé → timeout', async () => {
    const fetchMock = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const client = createApiClient({
      baseUrl: BASE,
      getAccessToken: async () => 'jeton',
      refreshAccessToken: async () => null,
      fetch: fetchMock as unknown as typeof fetch,
      timeoutMs: 20,
    })
    await expect(client.recordActivity()).rejects.toMatchObject({ code: 'timeout', message: TIMEOUT_MESSAGE })
  })

  it('n’envoie le code Apple de suppression que s’il est fourni', async () => {
    const { client, fetchMock } = setup([json(200, { ok: true, data: { deleted: true } }), json(200, { ok: true, data: { deleted: true } })])
    await client.deleteAccount({ confirmation: 'lina_b' })
    await client.deleteAccount({ confirmation: 'lina_b', appleAuthorizationCode: 'code-apple' })
    const bodies = fetchMock.mock.calls.map((call) => JSON.parse(((call as unknown as [string, RequestInit])[1].body as string)))
    expect(bodies).toEqual([{ confirmation: 'lina_b' }, { confirmation: 'lina_b', appleAuthorizationCode: 'code-apple' }])
  })
})
