import { NextResponse, type NextRequest } from 'next/server'
import { clearSupabaseCookies } from '@/lib/profiles/session-cookies'
import { getSiteUrl } from '@/lib/supabase/env'
import { createClient } from '@/lib/supabase/server'

/*
 * Déconnexion (propriétaire : agent COMPTES) : formulaire `POST /auth/deconnexion`
 * (menu du compte de la coquille, panneau « Mon espace », page Paramètres).
 * - POST uniquement (une simple visite ou une image ne déconnecte pas) ;
 * - protection CSRF : la requête doit venir du site (en-tête Origin, sinon Sec-Fetch-Site
 *   ou Referer de la même origine) ;
 * - ne déconnecte que cet appareil (scope « local »), puis 303 vers l'accueil.
 */

function allowedOrigins(request: NextRequest): Set<string> {
  const origins = new Set<string>([request.nextUrl.origin])
  try {
    origins.add(new URL(getSiteUrl()).origin)
  } catch {
    // getSiteUrl() renvoie toujours une URL valide ; garde-fou.
  }
  return origins
}

function isSameOriginRequest(request: NextRequest): boolean {
  const allowed = allowedOrigins(request)
  const origin = request.headers.get('origin')
  if (origin && origin !== 'null') return allowed.has(origin)

  // Navigateurs qui n'envoient pas Origin : métadonnées Fetch, puis Referer.
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite) return fetchSite === 'same-origin'
  const referer = request.headers.get('referer')
  if (referer) {
    try {
      return allowed.has(new URL(referer).origin)
    } catch {
      return false
    }
  }
  return false
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return new NextResponse('Requête refusée.', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }

  try {
    const supabase = await createClient()
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    // signOut garde la session si le serveur d'authentification est injoignable :
    // on efface alors les cookies nous-mêmes (la déconnexion doit toujours aboutir).
    if (error) await clearSupabaseCookies()
  } catch (error) {
    console.error('[entre-deux] Déconnexion incomplète :', error)
    await clearSupabaseCookies()
  }

  const response = NextResponse.redirect(new URL('/', request.url), { status: 303 })
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export function GET() {
  return new NextResponse('Utilise le bouton « Se déconnecter ».', {
    status: 405,
    headers: { Allow: 'POST', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
