import { isToComplete, site } from '@/config/site'
import { getSiteUrl } from '@/lib/supabase/env'

/*
 * Adresses de contenus d'Entre-Deux (formulaire /signaler et résolution des notices dans /admin).
 * Acceptées (docs/CONFORMITE.md D3) : URL du site, ou chemins /post/…, /u/…, /groupes/…, /taff/….
 * Isomorphe ; les origines autorisées viennent de la configuration (jamais de l'entrée).
 */

export type SiteContentKind = 'post' | 'offer' | 'profile' | 'community'
export type SiteContentRef = { kind: SiteContentKind; key: string; path: string }

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const ROUTES: readonly { kind: SiteContentKind; pattern: RegExp }[] = [
  { kind: 'post', pattern: new RegExp(`^/post/(${UUID})/?$`, 'i') },
  { kind: 'offer', pattern: new RegExp(`^/taff/(${UUID})/?$`, 'i') },
  { kind: 'profile', pattern: /^\/u\/([a-z0-9_]{3,20})\/?$/i },
  { kind: 'community', pattern: /^\/groupes\/([a-z0-9-]{3,40})\/?$/i },
]

function hostOf(value: string | undefined | null): string | null {
  if (!value || isToComplete(value)) return null
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.host.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Hôtes du site acceptés (URL publique configurée, déploiement Vercel, site.url). */
export function allowedSiteHosts(): string[] {
  const hosts = [
    hostOf(getSiteUrl()),
    hostOf(process.env.NEXT_PUBLIC_SITE_URL),
    hostOf(process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL),
    hostOf(process.env.NEXT_PUBLIC_VERCEL_URL),
    hostOf(site.url),
  ]
  return [...new Set(hosts.filter((host): host is string => host !== null))]
}

export type ParseSiteUrlResult =
  | { ok: true; ref: SiteContentRef; normalized: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'other_site' | 'not_content' }

/**
 * Analyse une adresse saisie : URL complète du site (avec ou sans https://) ou chemin commençant
 * par « / ». `normalized` = URL absolue sur l'origine publique du site (sans paramètres de suivi).
 */
export function parseSiteContentUrl(input: string, hosts: readonly string[] = allowedSiteHosts()): ParseSiteUrlResult {
  const value = input.trim()
  if (!value) return { ok: false, reason: 'empty' }
  if (value.length > 2000 || /[\u0000-\u001f\u007f\s]/.test(value)) return { ok: false, reason: 'invalid' }

  let url: URL
  try {
    if (value.startsWith('/')) {
      if (value.startsWith('//') || value.startsWith('/\\')) return { ok: false, reason: 'invalid' }
      url = new URL(value, 'https://entre-deux.invalid')
    } else {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'invalid' }
      if (url.username || url.password) return { ok: false, reason: 'invalid' }
      const host = url.host.toLowerCase().replace(/^www\./, '')
      if (!hosts.includes(host)) return { ok: false, reason: 'other_site' }
    }
  } catch {
    return { ok: false, reason: 'invalid' }
  }

  let pathname: string
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return { ok: false, reason: 'invalid' }
  }
  for (const route of ROUTES) {
    const match = route.pattern.exec(pathname)
    if (match) {
      const key = match[1].toLowerCase()
      const path = `${pathname.replace(/\/$/, '').split('/').slice(0, 2).join('/')}/${key}`
      return { ok: true, ref: { kind: route.kind, key, path }, normalized: `${getSiteUrl()}${path}` }
    }
  }
  return { ok: false, reason: 'not_content' }
}

/** Message d'erreur français pour une adresse refusée. */
export function siteUrlErrorMessage(reason: 'empty' | 'invalid' | 'other_site' | 'not_content'): string {
  switch (reason) {
    case 'empty':
      return 'Colle l’adresse exacte du contenu (Partager → Copier le lien).'
    case 'invalid':
      return 'Cette adresse n’est pas valide. Copie-la à nouveau depuis le bouton « Partager ».'
    case 'other_site':
      return 'Cette adresse n’est pas celle d’un contenu d’Entre-Deux. Ce formulaire ne concerne que les contenus publiés sur Entre-Deux.'
    case 'not_content':
      return 'Indique l’adresse d’un post, d’un profil, d’un groupe ou d’une offre : elle contient /post/, /u/, /groupes/ ou /taff/.'
  }
}
