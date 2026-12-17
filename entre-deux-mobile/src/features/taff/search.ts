/**
 * Logique pure des offres : nettoyage de la recherche, curseur, conversion des lignes, filtres
 * appliqués sur le téléphone (favoris). Reprise de src/lib/offers/queries.ts du site.
 */
import { Constants } from '@/shared/database.types'
import type { ContractType } from '@/shared/labels'
import { normalizeOfferUrl, offerDomain } from '@/shared/offers/rules'
import type { OfferCursor, OfferFilters, OfferSort, OfferView } from '@/shared/offers/types'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value))
}

/**
 * Texte de recherche sûr pour un filtre PostgREST : lettres, chiffres, espaces, tirets et
 * apostrophes seulement (pas de « % », « _ », « , », « ( »… qui changeraient la requête).
 * Identique à `sanitizeSearch` du site.
 */
export function sanitizeSearch(value: unknown, max = 60): string {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s'’-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/** Longueur minimale d'une recherche par mot (moins de requêtes inutiles pendant la frappe). */
export const MIN_SEARCH_LENGTH = 2
export const SEARCH_MAX = 60
export const CITY_MAX = 50

export function isContractType(value: unknown): value is ContractType {
  return typeof value === 'string' && (Constants.public.Enums.contract_type as readonly string[]).includes(value)
}

/** Filtres propres (recherche nettoyée, mot trop court ignoré), sans clé vide : stables pour le cache. */
export function normalizeFilters(input: { contract?: string | null; q?: string | null; city?: string | null; sort?: string | null }): OfferFilters {
  const q = sanitizeSearch(input.q, SEARCH_MAX)
  const city = sanitizeSearch(input.city, CITY_MAX)
  const sort: OfferSort = input.sort === 'expiration' ? 'expiration' : 'recent'
  return {
    ...(isContractType(input.contract) ? { contract: input.contract } : {}),
    ...(q.length >= MIN_SEARCH_LENGTH ? { q } : {}),
    ...(city.length >= MIN_SEARCH_LENGTH ? { city } : {}),
    sort,
  }
}

export function hasActiveFilters(filters: OfferFilters): boolean {
  return Boolean(filters.contract || filters.q || filters.city)
}

export function sortColumn(sort: OfferSort | undefined): 'created_at' | 'expires_at' {
  return sort === 'expiration' ? 'expires_at' : 'created_at'
}

/**
 * Filtre `.or()` de la page suivante (clé de tri puis id), comme le site. Renvoie null si le
 * curseur est invalide.
 */
export function cursorFilter(sort: OfferSort | undefined, cursor: OfferCursor | null | undefined): string | null {
  if (!cursor || !isIsoDate(cursor.at) || !isUuid(cursor.id)) return null
  const column = sortColumn(sort)
  const op = sort === 'expiration' ? 'gt' : 'lt'
  const at = JSON.stringify(cursor.at)
  return `${column}.${op}.${at},and(${column}.eq.${at},id.${op}.${cursor.id})`
}

type ProfileRow = { id: string; username: string; display_name: string; avatar_path: string | null }

export type OfferRow = {
  id: string
  contract: ContractType
  title: string
  company: string | null
  city: string | null
  salary: string | null
  url: string | null
  description: string | null
  contact: string | null
  created_at: string
  expires_at: string
  interest_count: number
  author_id: string
  author: ProfileRow | ProfileRow[] | null
}

/** Ligne de la base → offre affichée. `avatarUrlOf` calcule l'URL publique d'un avatar. */
export function toOfferView(
  row: OfferRow,
  viewerId: string,
  interestedIds: ReadonlySet<string>,
  avatarUrlOf: (path: string | null) => string | null,
): OfferView {
  const profile = Array.isArray(row.author) ? (row.author[0] ?? null) : row.author
  const url = row.url ? normalizeOfferUrl(row.url) : null
  return {
    id: row.id,
    contract: row.contract,
    title: row.title,
    company: row.company,
    city: row.city,
    salary: row.salary,
    url,
    url_domain: offerDomain(url),
    description: row.description,
    contact: row.contact,
    created_at: row.created_at,
    expires_at: row.expires_at,
    interest_count: Math.max(0, row.interest_count),
    interested_by_me: interestedIds.has(row.id),
    is_mine: row.author_id === viewerId,
    author: profile
      ? { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: avatarUrlOf(profile.avatar_path) }
      : null,
  }
}

/** Curseur de la page suivante, ou null s'il n'y en a pas. */
export function nextCursorOf(page: readonly Pick<OfferRow, 'id' | 'created_at' | 'expires_at'>[], hasMore: boolean, sort: OfferSort | undefined): OfferCursor | null {
  const last = page[page.length - 1]
  if (!hasMore || !last) return null
  return { at: sort === 'expiration' ? last.expires_at : last.created_at, id: last.id }
}

/** Texte comparable : minuscules, sans accents. */
function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR')
}

/** Mêmes filtres que la base, appliqués sur le téléphone (liste des favoris). */
export function matchesFilters(offer: Pick<OfferView, 'contract' | 'title' | 'company' | 'city'>, filters: OfferFilters): boolean {
  if (filters.contract && offer.contract !== filters.contract) return false
  if (filters.q) {
    const q = fold(filters.q)
    if (!fold(offer.title).includes(q) && !fold(offer.company ?? '').includes(q)) return false
  }
  if (filters.city && !fold(offer.city ?? '').includes(fold(filters.city))) return false
  return true
}
