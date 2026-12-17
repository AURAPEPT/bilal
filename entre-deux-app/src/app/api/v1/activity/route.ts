import { connection } from 'next/server'
import { z } from 'zod'
import { apiError, apiOk, authenticate, methodNotAllowed, readJson, withApi } from '@/lib/api/v1'
import { recordMemberActivityNow } from '@/lib/supabase/activity'

/*
 * POST /api/v1/activity (contrat : docs/API_V1.md §4) : activité du jour du membre du jeton
 * (mesure d'audience DSA, suivi des comptes inactifs). Au plus un appel en base par jour et
 * par instance, comme pour le site (src/lib/supabase/activity.ts), mais sans after().
 */

const schema = z.object({}).strict()

export const POST = withApi('activity', async (request) => {
  const auth = await authenticate(request)
  if (auth instanceof Response) return auth
  const body = await readJson(request, schema, { allowEmpty: true })
  if (body instanceof Response) return body

  const outcome = await recordMemberActivityNow(auth.user.id)
  if (outcome === 'unavailable') return apiError('unavailable')
  if (outcome === 'failed') return apiError('server_error')
  return apiOk({ recorded: true })
})

async function notAllowed() {
  await connection()
  return methodNotAllowed()
}

// Toute autre méthode : 405 avec « Allow: POST » (OPTIONS compris : pas de CORS).
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE, notAllowed as OPTIONS }
