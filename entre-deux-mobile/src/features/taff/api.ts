/**
 * Lectures et écritures des offres, avec le client Supabase de la personne connectée (RLS : les
 * offres des comptes bloqués sont invisibles, on ne modifie que les siennes). Mêmes requêtes
 * que le site (src/lib/offers/queries.ts, src/lib/actions/offers.ts). Offres expirées exclues.
 *
 * Les erreurs Supabase sont relancées telles quelles : `humanizeError()` en fait un message, et
 * `shouldRetry()` (src/lib/query.ts) sait qu'une erreur de droits ne se réessaie pas.
 */
import { avatarUrl } from '@/lib/avatar'
import { supabase } from '@/lib/supabase'
import { OFFERS_PAGE_MAX, OFFERS_PAGE_SIZE, type OfferCursor, type OfferFilters, type OfferPage, type OfferView } from '@/shared/offers/types'
import { offerExpiresAt, type OfferFormValues } from './offerForm'
import { cursorFilter, isUuid, nextCursorOf, sortColumn, toOfferView, type OfferRow } from './search'

const OFFER_SELECT =
  'id, contract, title, company, city, salary, url, description, contact, created_at, expires_at, interest_count, author_id, author:profiles!job_offers_author_id_fkey ( id, username, display_name, avatar_path )'

/** Erreur métier simple (message déjà en français). */
export class OfferError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OfferError'
  }
}

/** Intérêts de la personne pour ces offres (une requête groupée, comme le site). */
async function interestsOf(userId: string, rows: readonly OfferRow[]): Promise<Set<string>> {
  const others = rows.filter((row) => row.author_id !== userId).map((row) => row.id)
  if (others.length === 0) return new Set()
  const { data, error } = await supabase.from('offer_interests').select('offer_id').eq('user_id', userId).in('offer_id', others)
  // Comme le site : une lecture des intérêts ratée n'empêche pas d'afficher les offres.
  if (error) return new Set()
  return new Set((data ?? []).map((item) => item.offer_id))
}

async function hydrate(userId: string, rows: readonly OfferRow[]): Promise<OfferView[]> {
  const interested = await interestsOf(userId, rows)
  return rows.map((row) => toOfferView(row, userId, interested, (path) => avatarUrl(path)))
}

/** Une page d'offres (curseur : clé de tri + id). */
export async function fetchOffersPage(userId: string, filters: OfferFilters, cursor: OfferCursor | null, limit = OFFERS_PAGE_SIZE): Promise<OfferPage> {
  const size = Math.min(Math.max(Math.trunc(limit), 1), OFFERS_PAGE_MAX)
  const column = sortColumn(filters.sort)
  const ascending = filters.sort === 'expiration'

  let query = supabase.from('job_offers').select(OFFER_SELECT).gt('expires_at', new Date().toISOString())
  if (filters.contract) query = query.eq('contract', filters.contract)
  if (filters.q) query = query.or(`title.ilike."%${filters.q}%",company.ilike."%${filters.q}%"`)
  if (filters.city) query = query.ilike('city', `%${filters.city}%`)
  const after = cursorFilter(filters.sort, cursor)
  if (after) query = query.or(after)

  const { data, error } = await query.order(column, { ascending }).order('id', { ascending }).limit(size + 1)
  if (error) throw error

  const rows = (data ?? []) as unknown as OfferRow[]
  const hasMore = rows.length > size
  const page = rows.slice(0, size)
  return { offers: await hydrate(userId, page), nextCursor: nextCursorOf(page, hasMore, filters.sort) }
}

/** Offres non expirées parmi ces ids (favoris), par paquets de 50. */
export async function fetchOffersByIds(userId: string, ids: readonly string[]): Promise<OfferView[]> {
  const valid = [...new Set(ids.filter(isUuid))]
  if (valid.length === 0) return []
  const chunks: string[][] = []
  for (let index = 0; index < valid.length; index += OFFERS_PAGE_MAX) chunks.push(valid.slice(index, index + OFFERS_PAGE_MAX))
  const now = new Date().toISOString()
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await supabase.from('job_offers').select(OFFER_SELECT).in('id', chunk).gt('expires_at', now)
      if (error) throw error
      return (data ?? []) as unknown as OfferRow[]
    }),
  )
  return hydrate(userId, results.flat())
}

/** Une offre visible et non expirée, ou null. */
export async function fetchOffer(userId: string, offerId: string): Promise<OfferView | null> {
  if (!isUuid(offerId)) return null
  const { data, error } = await supabase
    .from('job_offers')
    .select(OFFER_SELECT)
    .eq('id', offerId)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const [offer] = await hydrate(userId, [data as unknown as OfferRow])
  return offer ?? null
}

/** « Je suis intéressé·e » : ajoute ou retire son intérêt (idempotent, comme le site). */
export async function setOfferInterest(userId: string, offerId: string, interested: boolean): Promise<void> {
  if (!isUuid(offerId)) throw new OfferError('Cette offre n’existe pas (ou plus).')
  if (interested) {
    const { error } = await supabase
      .from('offer_interests')
      .upsert({ offer_id: offerId, user_id: userId }, { onConflict: 'offer_id,user_id', ignoreDuplicates: true })
    if (error && error.code !== '23505') {
      if (error.code === '42501') throw new OfferError('Tu ne peux pas te dire intéressé·e par cette offre.')
      throw error
    }
    return
  }
  const { error } = await supabase.from('offer_interests').delete().eq('offer_id', offerId).eq('user_id', userId)
  if (error) throw error
}

/** Supprime une de ses offres. */
export async function deleteOffer(userId: string, offerId: string): Promise<void> {
  if (!isUuid(offerId)) throw new OfferError('Cette offre n’existe pas (ou plus).')
  const { data, error } = await supabase.from('job_offers').delete().eq('id', offerId).eq('author_id', userId).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw new OfferError('Cette offre n’existe plus, ou tu ne peux pas la supprimer.')
}

/** Publie une offre validée ; renvoie son id. */
export async function createOffer(userId: string, offer: OfferFormValues, now: number = Date.now()): Promise<string> {
  const { data, error } = await supabase
    .from('job_offers')
    .insert({
      author_id: userId,
      contract: offer.contract,
      title: offer.title,
      company: offer.company,
      city: offer.city,
      salary: offer.salary,
      url: offer.url,
      description: offer.description,
      contact: offer.contact,
      expires_at: offerExpiresAt(offer.duration, now).toISOString(),
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}
