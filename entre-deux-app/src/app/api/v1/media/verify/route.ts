import { connection } from 'next/server'
import { z } from 'zod'
import { apiError, apiOk, authenticate, methodNotAllowed, readJson, withApi } from '@/lib/api/v1'
import { APP_ERROR_MESSAGES } from '@/lib/errors'
import { mediaPathOwner, verifyAndRegisterMedia } from '@/lib/media/verify'

/*
 * POST /api/v1/media/verify (contrat : docs/API_V1.md §2) : vérifie le type réel de fichiers
 * déjà envoyés dans Storage par l'appli, puis les inscrit au registre des médias vérifiés.
 * Même logique que les Server Actions du site (src/lib/media/verify.ts).
 */

const schema = z
  .object({
    bucket: z.enum(['avatars', 'post-media', 'message-media']),
    paths: z.array(z.string().min(1).max(120)).min(1).max(4),
    expected: z.array(z.enum(['image', 'video'])).min(1).max(4),
  })
  .strict()
  .superRefine((value, ctx) => {
    const problem = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (value.expected.length !== value.paths.length) problem('Un type attendu par fichier.')
    if (new Set(value.paths).size !== value.paths.length) problem('Fichier en double.')
    if (value.bucket !== 'post-media') {
      if (value.paths.length > 1) problem('Un seul fichier pour ce bucket.')
      if (value.expected.some((kind) => kind !== 'image')) problem('Photos uniquement pour ce bucket.')
    }
    if (value.expected.includes('video') && value.paths.length > 1) problem('Une vidéo se publie seule.')
  })

const STATUS_CODE = {
  invalid_media: 'invalid_media',
  rate_limited: 'rate_limited',
  server_error: 'server_error',
  unavailable: 'unavailable',
} as const

export const POST = withApi('media/verify', async (request) => {
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const body = await readJson(request, schema)
  if (body instanceof Response) return body

  const owners = body.paths.map(mediaPathOwner)
  if (owners.some((owner) => owner === null)) return apiError('invalid_request')
  if (owners.some((owner) => owner !== auth.user.id.toLowerCase())) return apiError('forbidden')

  // Compte suspendu : plus aucun envoi (comme les politiques Storage et les Server Actions).
  const { data: profile, error } = await auth.supabase.rpc('my_profile').maybeSingle()
  if (error) return apiError('server_error')
  if (!profile) return apiError('forbidden')
  if (profile.suspended_until && new Date(profile.suspended_until).getTime() > Date.now()) {
    return apiError('forbidden', APP_ERROR_MESSAGES.account_suspended)
  }

  const result = await verifyAndRegisterMedia(
    body.bucket,
    body.paths.map((path, i) => ({ path, expected: body.expected[i] })),
    auth.user.id,
  )
  if (!result.ok) return apiError(STATUS_CODE[result.code], result.error)
  return apiOk({
    media: result.media.map((media, i) => ({ path: body.paths[i], kind: media.kind, mime: media.mime })),
  })
})

async function notAllowed() {
  await connection()
  return methodNotAllowed()
}

// Toute autre méthode : 405 avec « Allow: POST » (OPTIONS compris : pas de CORS).
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE, notAllowed as OPTIONS }
