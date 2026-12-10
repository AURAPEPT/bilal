import { NextResponse, type NextRequest } from 'next/server'
import { updateSession, withSessionCookies } from '@/lib/supabase/proxy'

/** Préfixes réservés aux membres connectés (l'onboarding est vérifié dans les pages). */
const PROTECTED_PREFIXES = [
  '/fil',
  '/post',
  '/taff',
  '/u',
  '/amis',
  '/messages',
  '/groupes',
  '/notifications',
  '/parametres',
  '/bienvenue',
  '/admin',
  '/moderation',
] as const

function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

/** Chemin interne sûr (commence par « / », pas « // » ni « /\ », même origine), sinon null. */
function safeInternalPath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return null
  }
  const base = 'https://entre-deux.invalid'
  try {
    const url = new URL(value, base)
    // La normalisation peut produire « //hôte » (« /.//hôte », « /%2e//hôte ») : refusé.
    if (url.origin !== base || /^[/\\]{2}/.test(url.pathname)) return null
    return `${url.pathname}${url.search}`
  } catch {
    return null
  }
}

function redirectTo(request: NextRequest, path: string, session: NextResponse): NextResponse {
  const url = new URL(path, request.nextUrl.origin)
  return withSessionCookies(session, NextResponse.redirect(url))
}

export async function proxy(request: NextRequest) {
  // 1. Toujours rafraîchir la session (cookies) en premier.
  const { response, userId } = await updateSession(request)

  // Les Server Actions (POST) ne sont jamais redirigées ici : elles vérifient elles-mêmes
  // l'utilisateur (une redirection 307 rejouerait le POST sur /connexion).
  if (request.method !== 'GET' && request.method !== 'HEAD') return response

  const { pathname, search } = request.nextUrl

  // 2. Visiteur non connecté sur une page membre → /connexion?next=<chemin demandé>.
  if (!userId && isProtected(pathname)) {
    const next = safeInternalPath(`${pathname}${search}`) ?? '/fil'
    return redirectTo(request, `/connexion?next=${encodeURIComponent(next)}`, response)
  }

  // 3. Membre déjà connecté sur /connexion → la page demandée (next) ou le fil.
  if (userId && pathname === '/connexion') {
    const next = safeInternalPath(request.nextUrl.searchParams.get('next'))
    const target = next && !next.startsWith('/connexion') ? next : '/fil'
    return redirectTo(request, target, response)
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Toutes les routes sauf :
     * - _next/static (fichiers compilés), _next/image (optimiseur d'images),
     * - favicon.ico, robots.txt, sitemap.xml,
     * - api/cron/ (tâches planifiées : pas de session, authentifiées par CRON_SECRET),
     * - api/v1/ (API de l'appli iPhone, docs/API_V1.md : jeton Bearer, jamais de redirection
     *   ni de cookie),
     * - les fichiers image servis depuis public/ ou app/ (icon.svg…).
     */
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|api/cron/|api/v1/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
}
