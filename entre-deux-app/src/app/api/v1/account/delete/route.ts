import { connection } from 'next/server'
import { z } from 'zod'
import { deleteAccountForUser } from '@/lib/account/delete'
import { apiError, apiOk, authenticate, methodNotAllowed, readJson, withApi } from '@/lib/api/v1'

/*
 * POST /api/v1/account/delete (contrat : docs/API_V1.md §3) : suppression définitive du compte
 * du jeton, confirmée par son pseudo (même logique que la Server Action deleteAccount), puis
 * révocation facultative des jetons « Se connecter avec Apple ».
 */

export const maxDuration = 30

const schema = z
  .object({
    confirmation: z.string().min(1).max(60),
    appleAuthorizationCode: z.string().min(1).max(4096).optional(),
  })
  .strict()

export const POST = withApi('account/delete', async (request) => {
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const body = await readJson(request, schema)
  if (body instanceof Response) return body

  const result = await deleteAccountForUser({
    user: auth.user,
    confirmation: body.confirmation,
    supabase: auth.supabase,
    appleAuthorizationCode: body.appleAuthorizationCode ?? null,
  })
  if (!result.ok) return apiError(result.code, result.message)
  return apiOk({ deleted: true })
})

async function notAllowed() {
  await connection()
  return methodNotAllowed()
}

// Toute autre méthode : 405 avec « Allow: POST » (OPTIONS compris : pas de CORS).
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE, notAllowed as OPTIONS }
