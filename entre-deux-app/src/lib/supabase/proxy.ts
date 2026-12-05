import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/lib/database.types'
import { getSupabaseEnv, supabaseCookieOptions, warnMissingSupabaseEnv } from './env'

export type SessionUpdate = {
  /** Réponse « continuer » portant les cookies de session rafraîchis. */
  response: NextResponse
  /** Identifiant de l'utilisateur si le jeton est valide, sinon null. */
  userId: string | null
  /** false si les variables Supabase manquent (aucune session possible). */
  configured: boolean
}

/**
 * Rafraîchit la session Supabase (cookies) pour la requête en cours. À appeler dans
 * src/proxy.ts, avant toute autre logique.
 *
 * - Le jeton est vérifié par getClaims() (signature JWT) ; si le jeton d'accès a expiré,
 *   il est renouvelé avec le jeton de rafraîchissement et les nouveaux cookies sont posés à
 *   la fois sur la requête (pour les Server Components) et sur la réponse (pour le navigateur).
 * - Variables d'environnement absentes : pas de plantage, message clair dans la console
 *   (une fois) et `userId: null`.
 * - Le proxy ne suffit pas comme contrôle d'accès : chaque page / Server Action revérifie
 *   l'utilisateur (src/lib/auth.ts) et la RLS protège les données.
 */
export async function updateSession(request: NextRequest): Promise<SessionUpdate> {
  let response = NextResponse.next({ request })

  const env = getSupabaseEnv()
  if (!env) {
    warnMissingSupabaseEnv()
    return { response, userId: null, configured: false }
  }

  const supabase = createServerClient<Database>(env.url, env.anonKey, {
    cookieOptions: supabaseCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
        // En-têtes anti-cache : une réponse qui pose des cookies d'auth ne doit pas être mise
        // en cache par un CDN (sinon la session d'un membre pourrait être servie à un autre).
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
      },
    },
  })

  // Ne rien intercaler entre la création du client et getClaims() : c'est cet appel qui
  // rafraîchit la session si nécessaire.
  let userId: string | null = null
  try {
    const { data } = await supabase.auth.getClaims()
    const sub = data?.claims?.sub
    userId = typeof sub === 'string' && sub.length > 0 ? sub : null
  } catch (error) {
    // Supabase injoignable : on continue sans session plutôt que de faire tomber le site.
    console.error('[entre-deux] Vérification de session impossible :', error)
  }

  return { response, userId, configured: true }
}

/**
 * Recopie sur `target` (ex. une redirection) les cookies et en-têtes anti-cache posés par
 * updateSession sur `source`, pour ne pas perdre une session fraîchement renouvelée.
 */
export function withSessionCookies(source: NextResponse, target: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) target.cookies.set(cookie)
  for (const key of ['cache-control', 'expires', 'pragma']) {
    const value = source.headers.get(key)
    if (value) target.headers.set(key, value)
  }
  return target
}
