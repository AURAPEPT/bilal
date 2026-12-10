import 'server-only'

import { getSessionUser } from '@/lib/auth'
import { toAuthor, isUuid } from '@/lib/posts/queries'
import { createClient } from '@/lib/supabase/server'
import { offerDomain, normalizeOfferUrl } from './rules'
import {
  OFFERS_PAGE_MAX,
  OFFERS_PAGE_SIZE,
  type ContractType,
  type OfferCursor,
  type OfferFilters,
  type OfferPage,
  type OfferView,
} from './types'

/*
 * Lectures des bons plans (propriétaire : agent FIL). Client serveur de l'utilisateur
 * (RLS : offres des personnes bloquées invisibles) ; à appeler sous <Suspense> ou dans une
 * Server Action ; jamais dans 'use cache'. Offres expirées exclues.
 */

const OFFER_SELECT = `
  id, contract, title, company, city, salary, url, description, contact, created_at, expires_at, interest_count, author_id,
  author:profiles!job_offers_author_id_fkey ( id, username, display_name, avatar_path )
`

type ProfileRow = { id: string; username: string; display_name: string; avatar_path: string | null }

type OfferRow = {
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

/**
 * Texte de recherche sûr pour un filtre PostgREST : lettres, chiffres, espaces, tirets et
 * apostrophes seulement (pas de « % », « _ », « , », « ( »… qui changeraient la requête).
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

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value))
}

type ServerClient = Awaited<ReturnType<typeof createClient>>

/** Lignes → OfferView : intérêts de l'utilisateur lus en une requête groupée. */
async function hydrateOffers(supabase: ServerClient, page: OfferRow[], userId: string): Promise<OfferView[]> {
  let interested = new Set<string>()
  const others = page.filter((r) => r.author_id !== userId).map((r) => r.id)
  if (others.length > 0) {
    const { data: mine, error: interestError } = await supabase
      .from('offer_interests')
      .select('offer_id')
      .eq('user_id', userId)
      .in('offer_id', others)
    if (interestError) console.error('[entre-deux] Lecture des intérêts impossible :', interestError.message)
    interested = new Set((mine ?? []).map((i) => i.offer_id))
  }

  return page.map((row) => {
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
      interest_count: row.interest_count,
      interested_by_me: interested.has(row.id),
      is_mine: row.author_id === userId,
      author: toAuthor(row.author),
    }
  })
}

/** Une offre non expirée visible par l'utilisateur courant, ou null. */
export async function getOffer(id: string): Promise<OfferView | null> {
  if (!isUuid(id)) return null
  const user = await getSessionUser()
  if (!user) return null
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('job_offers')
    .select(OFFER_SELECT)
    .eq('id', id)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  if (error) throw new Error(`Lecture de l’offre impossible : ${error.message}`)
  if (!data) return null
  const [offer] = await hydrateOffers(supabase, [data as unknown as OfferRow], user.id)
  return offer ?? null
}

export async function getOffers(
  opts: OfferFilters & { cursor?: OfferCursor | null; limit?: number; authorId?: string } = {},
): Promise<OfferPage> {
  const empty: OfferPage = { offers: [], nextCursor: null }
  const user = await getSessionUser()
  if (!user) return empty

  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? OFFERS_PAGE_SIZE), 1), OFFERS_PAGE_MAX)
  const sort = opts.sort === 'expiration' ? 'expiration' : 'recent'
  const sortColumn = sort === 'expiration' ? 'expires_at' : 'created_at'
  const ascending = sort === 'expiration'
  const q = sanitizeSearch(opts.q)
  const city = sanitizeSearch(opts.city, 50)

  const supabase = await createClient()
  let query = supabase.from('job_offers').select(OFFER_SELECT).gt('expires_at', new Date().toISOString())
  if (opts.contract) query = query.eq('contract', opts.contract)
  if (opts.authorId && isUuid(opts.authorId)) query = query.eq('author_id', opts.authorId)
  if (q) query = query.or(`title.ilike."%${q}%",company.ilike."%${q}%"`)
  if (city) query = query.ilike('city', `%${city}%`)
  if (opts.cursor && isIsoDate(opts.cursor.at) && isUuid(opts.cursor.id)) {
    const at = JSON.stringify(opts.cursor.at)
    const op = ascending ? 'gt' : 'lt'
    query = query.or(`${sortColumn}.${op}.${at},and(${sortColumn}.eq.${at},id.${op}.${opts.cursor.id})`)
  }

  const { data, error } = await query
    .order(sortColumn, { ascending })
    .order('id', { ascending })
    .limit(limit + 1)
  if (error) throw new Error(`Lecture des offres impossible : ${error.message}`)

  const rows = (data ?? []) as unknown as OfferRow[]
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)

  const offers = await hydrateOffers(supabase, page, user.id)

  const last = page[page.length - 1]
  const nextCursor: OfferCursor | null =
    hasMore && last ? { at: sort === 'expiration' ? last.expires_at : last.created_at, id: last.id } : null
  return { offers, nextCursor }
}
