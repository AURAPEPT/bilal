/**
 * Liens entrants (liens universels https du site, schéma `entredeux://`) → route de l'appli.
 * Fonction pure, utilisée par app/+native-intent.tsx. Propriétaire : CROISSANCE.
 *
 * Liste blanche STRICTE, un seul segment après le préfixe (mêmes chemins que le fichier
 * apple-app-site-association du site, entre-deux-app/src/app/.well-known/) :
 *   /post/<uuid>   /taff/<uuid>   /u/<pseudo>   /groupes/<adresse>
 * Tout le reste → '/' (l'appli choisit l'écran d'accueil selon la session).
 *
 * Apple, « Supporting universal links in your app » (lu le 11/12/2026,
 * https://developer.apple.com/documentation/xcode/supporting-universal-links-in-your-app) :
 * « Universal links offer a potential attack vector into your app, so make sure to validate all
 * URL parameters and discard any malformed URLs. » D'où un analyseur volontairement étroit (pas
 * de `new URL`, dont les normalisations — « .. », encodage, hôte — sont justement ce qu'on veut
 * refuser) : aucun paramètre n'est transmis, aucun encodage n'est décodé, l'hôte doit être
 * exactement celui du site, en https.
 */

/** Formats des identifiants, repris du site et de la base. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
// entre-deux-app/supabase/migrations/20261204000100_schema.sql : profiles_username_format
const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/
// même migration : communities_slug_format
const SLUG_PATTERN = /^[a-z0-9-]{3,40}$/
// entre-deux-app/src/lib/actions/communities.ts : RESERVED_SLUGS (pages du site, pas des groupes)
const RESERVED_SLUGS = new Set(['nouveau', 'new', 'creer', 'admin', 'membres', 'a-propos'])

const APP_SCHEME = 'entredeux'
const MAX_LENGTH = 2048
const HOME = '/'

type Rule = { prefix: 'post' | 'taff' | 'u' | 'groupes'; accepts: (value: string) => boolean }

const RULES: readonly Rule[] = [
  { prefix: 'post', accepts: (v) => UUID_PATTERN.test(v) },
  { prefix: 'taff', accepts: (v) => UUID_PATTERN.test(v) },
  { prefix: 'u', accepts: (v) => USERNAME_PATTERN.test(v) },
  { prefix: 'groupes', accepts: (v) => SLUG_PATTERN.test(v) && !RESERVED_SLUGS.has(v) },
]

/**
 * Autorité (`hôte[:port]`, en minuscules) de l'adresse du site, seulement si elle est en https ;
 * sinon `null` (pas de lien universel possible en http, ni en développement local).
 */
export function siteAuthority(siteUrl: string | null | undefined): string | null {
  if (!siteUrl) return null
  const match = /^https:\/\/([a-z0-9.-]+(?::\d{1,5})?)\/*$/i.exec(siteUrl.trim())
  return match ? match[1].toLowerCase() : null
}

/** Espace, caractère de contrôle (ASCII ou Unicode « C ») ou barre oblique inverse. */
function hasUnsafeCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f || code === 0x5c) return true
  }
  return /[\s\p{C}]/u.test(value)
}

/** Chemin (sans paramètre ni ancre) d'un lien entrant reconnu comme « à nous », sinon `null`. */
function extractPath(input: string, authority: string | null): string | null {
  // Schéma de l'appli : entredeux://post/<id>, entredeux:///post/<id> ou entredeux:/post/<id>.
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(input)
  if (scheme) {
    const name = scheme[1].toLowerCase()
    const rest = input.slice(scheme[0].length)
    if (name === APP_SCHEME) return `/${rest.replace(/^\/+/, '')}`
    if (name === 'https' && authority) {
      const match = /^\/\/([^/?#]*)(.*)$/.exec(rest)
      if (!match || match[1].toLowerCase() !== authority) return null
      return match[2] === '' ? '/' : match[2]
    }
    return null
  }
  // Chemin déjà extrait (« /post/<id> ») : pas « //hôte ».
  if (input.startsWith('/') && !input.startsWith('//')) return input
  return null
}

/**
 * Route de l'appli pour un lien entrant, ou '/' si le lien n'est pas dans la liste blanche
 * (autre domaine, http, chemin inconnu, identifiant invalide, « .. », encodage…).
 */
export function resolveIncomingLink(input: unknown, siteUrl: string | null | undefined): string {
  if (typeof input !== 'string') return HOME
  const raw = input.trim()
  // Aucun espace, caractère de contrôle ni barre oblique inverse ; longueur raisonnable.
  if (!raw || raw.length > MAX_LENGTH || hasUnsafeCharacter(raw)) return HOME

  const withQuery = extractPath(raw, siteAuthority(siteUrl))
  if (withQuery === null) return HOME
  // Paramètres et ancre ignorés : rien n'est transmis à l'écran.
  const path = withQuery.split(/[?#]/, 1)[0]
  // Aucun encodage ni « . » / « .. » : les identifiants valides n'en contiennent jamais.
  if (path.includes('%')) return HOME

  const segments = path.split('/').slice(1)
  if (segments.length === 3 && segments[2] === '') segments.pop() // une barre finale tolérée
  if (segments.length !== 2) return HOME
  const [prefix, rawValue] = segments
  const value = rawValue.toLowerCase() // UUID, pseudo et adresse de groupe sont en minuscules
  const rule = RULES.find((r) => r.prefix === prefix)
  if (!rule || !rule.accepts(value)) return HOME
  return `/${rule.prefix}/${value}`
}

/**
 * Vrai si le lien vient d'un AUTRE schéma que ceux de l'appli et du web (retour de connexion
 * Google, client de développement d'Expo…). Appli déjà ouverte : on ne navigue pas pour ceux-là.
 */
export function isForeignSchemeLink(input: unknown): boolean {
  if (typeof input !== 'string') return false
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(input.trim())
  if (!scheme) return false
  const name = scheme[1].toLowerCase()
  return name !== APP_SCHEME && name !== 'https' && name !== 'http'
}
