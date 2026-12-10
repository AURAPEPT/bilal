import { describe, expect, it } from '@jest/globals'
import type { InfiniteData } from '@tanstack/react-query'
import type { OfferCursor, OfferPage, OfferView } from '@/shared/offers/types'
import { patchOffersData } from '../cache'
import { EMPTY_FAVORITES, MAX_FAVORITES, parseFavorites, toggleFavorite } from '../favorites'
import { expiresSoon, interestLabel } from '../format'
import { EMPTY_OFFER_FORM, firstErrorField, offerExpiresAt, validateOfferForm } from '../offerForm'
import { cursorFilter, matchesFilters, nextCursorOf, normalizeFilters, sanitizeSearch, toOfferView, type OfferRow } from '../search'
import { offerShareText, offerWebUrl } from '../share'

const ID = '0b6f5d1e-6c4f-4a57-9d7e-1f2a3b4c5d6e'
const ID2 = '1c7a6e2f-7d5a-4b68-8e8f-2a3b4c5d6e7f'

function offer(overrides: Partial<OfferView> = {}): OfferView {
  return {
    id: ID,
    contract: 'cdi',
    title: 'Préparateur·rice de commandes',
    company: 'Entrepôt Rhône',
    city: 'Lyon',
    salary: null,
    url: null,
    url_domain: null,
    description: 'Missions variées.',
    contact: null,
    created_at: '2026-12-08T10:00:00.000Z',
    expires_at: '2027-01-07T10:00:00.000Z',
    interest_count: 2,
    interested_by_me: false,
    is_mine: false,
    author: null,
    ...overrides,
  }
}

describe('recherche et filtres', () => {
  it('nettoie la recherche comme le site (pas de caractères qui changent la requête)', () => {
    expect(sanitizeSearch('  vendeur%,(test)  _ ')).toBe('vendeur test')
    expect(sanitizeSearch('aide‑soignant·e d’Annecy')).toBe('aide soignant e d’Annecy')
    expect(sanitizeSearch(42)).toBe('')
    expect(sanitizeSearch('a'.repeat(100)).length).toBe(60)
  })

  it('filtres stables : contrat inconnu ignoré, mot trop court ignoré, tri par défaut', () => {
    expect(normalizeFilters({ contract: 'cdi', q: 'vendeur', city: 'Lyon' })).toEqual({ contract: 'cdi', q: 'vendeur', city: 'Lyon', sort: 'recent' })
    expect(normalizeFilters({ contract: 'freelance', q: 'v', city: ' ', sort: 'expiration' })).toEqual({ sort: 'expiration' })
  })

  it('curseur de pagination : même filtre que le site, invalide → null', () => {
    expect(cursorFilter('recent', { at: '2026-12-08T10:00:00.000Z', id: ID })).toBe(
      `created_at.lt."2026-12-08T10:00:00.000Z",and(created_at.eq."2026-12-08T10:00:00.000Z",id.lt.${ID})`,
    )
    expect(cursorFilter('expiration', { at: '2027-01-07T10:00:00.000Z', id: ID })).toContain('expires_at.gt.')
    expect(cursorFilter('recent', { at: 'hier', id: ID })).toBeNull()
    expect(cursorFilter('recent', { at: '2026-12-08T10:00:00.000Z', id: 'x,y' })).toBeNull()
    expect(nextCursorOf([{ id: ID, created_at: 'c', expires_at: 'e' }], true, 'recent')).toEqual({ at: 'c', id: ID })
    expect(nextCursorOf([{ id: ID, created_at: 'c', expires_at: 'e' }], false, 'recent')).toBeNull()
  })

  it('filtre local des favoris : sans accents ni majuscules', () => {
    const item = offer()
    expect(matchesFilters(item, { q: 'preparateur' })).toBe(true)
    expect(matchesFilters(item, { q: 'rhone' })).toBe(true)
    expect(matchesFilters(item, { city: 'lyon' })).toBe(true)
    expect(matchesFilters(item, { contract: 'cdd' })).toBe(false)
    expect(matchesFilters(item, { city: 'Paris' })).toBe(false)
  })
})

describe('toOfferView', () => {
  const row: OfferRow = {
    id: ID,
    contract: 'interim',
    title: 'Cariste',
    company: 'Agence Plus',
    city: 'Lille',
    salary: '12 €/h',
    url: 'http://pas-securise.fr',
    description: null,
    contact: null,
    created_at: '2026-12-08T10:00:00.000Z',
    expires_at: '2027-01-07T10:00:00.000Z',
    interest_count: -1,
    author_id: 'moi',
    author: [{ id: 'moi', username: 'lina', display_name: 'Lina', avatar_path: 'a/b.jpg' }],
  }

  it('lien non https retiré, compteur jamais négatif, « mon offre », auteur', () => {
    const view = toOfferView(row, 'moi', new Set([ID]), (path) => (path ? `https://cdn/${path}` : null))
    expect(view.url).toBeNull()
    expect(view.url_domain).toBeNull()
    expect(view.interest_count).toBe(0)
    expect(view.is_mine).toBe(true)
    expect(view.interested_by_me).toBe(true)
    expect(view.author).toEqual({ id: 'moi', username: 'lina', display_name: 'Lina', avatar_url: 'https://cdn/a/b.jpg' })
  })

  it('lien https gardé avec son domaine', () => {
    const view = toOfferView({ ...row, url: 'https://www.exemple.fr/offre/1', author: null }, 'autre', new Set(), () => null)
    expect(view.url).toBe('https://www.exemple.fr/offre/1')
    expect(view.url_domain).toBe('exemple.fr')
    expect(view.is_mine).toBe(false)
    expect(view.author).toBeNull()
  })
})

describe('cache des offres', () => {
  const pages: InfiniteData<OfferPage, OfferCursor | null> = {
    pages: [{ offers: [offer(), offer({ id: ID2 })], nextCursor: null }],
    pageParams: [null],
  }
  const like = (item: OfferView) => ({ ...item, interested_by_me: true, interest_count: item.interest_count + 1 })

  it('liste paginée, liste simple, détail', () => {
    const patched = patchOffersData(pages, ID, like) as typeof pages
    expect(patched.pages[0]?.offers[0]).toMatchObject({ interested_by_me: true, interest_count: 3 })
    expect(patched.pages[0]?.offers[1]).toBe(pages.pages[0]?.offers[1])
    expect((patchOffersData([offer()], ID, like) as OfferView[])[0]?.interest_count).toBe(3)
    expect((patchOffersData(offer(), ID, like) as OfferView).interest_count).toBe(3)
  })

  it('même référence si l’offre est absente ; null retire l’offre', () => {
    expect(patchOffersData(pages, 'absente', like)).toBe(pages)
    const removed = patchOffersData(pages, ID, () => null) as typeof pages
    expect(removed.pages[0]?.offers.map((item) => item.id)).toEqual([ID2])
    expect(patchOffersData(offer(), ID, () => null)).toBeNull()
  })
})

describe('formulaire « Publier un bon plan »', () => {
  const valid = { ...EMPTY_OFFER_FORM, contract: 'cdi' as const, title: 'Vendeur·se', company: 'Boulangerie Martin', city: 'Lyon', description: 'Vente et accueil.', certify: true }

  it('valeurs nettoyées, champs facultatifs vides → null', () => {
    const result = validateOfferForm({ ...valid, title: '  Vendeur·se  ', salary: '  ', url: '' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.title).toBe('Vendeur·se')
      expect(result.value.salary).toBeNull()
      expect(result.value.url).toBeNull()
      expect(result.value.duration).toBe(30)
    }
  })

  it('messages du site : contrat, champs requis, lien, case à cocher', () => {
    const result = validateOfferForm({ ...EMPTY_OFFER_FORM, url: 'http://exemple.fr' })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(['certify', 'city', 'company', 'contract', 'description', 'title', 'url'])
      expect(result.errors.certify).toBe('Coche la case pour certifier ton offre avant de la publier.')
      expect(firstErrorField(result.errors)).toBe('contract')
    }
  })

  it('durée hors liste refusée ; expiration = maintenant + durée − 1 minute', () => {
    expect(validateOfferForm({ ...valid, duration: 45 }).ok).toBe(false)
    const now = Date.parse('2026-12-10T12:00:00.000Z')
    expect(offerExpiresAt(30, now).toISOString()).toBe('2027-01-09T11:59:00.000Z')
  })
})

describe('favoris', () => {
  it('ajoute en tête, retire, limite, ignore les données corrompues', () => {
    const now = new Date('2026-12-10T12:00:00Z')
    const added = toggleFavorite(EMPTY_FAVORITES, offer(), now)
    expect(added.saved).toBe(true)
    expect(added.data.items[0]).toMatchObject({ id: ID, title: 'Préparateur·rice de commandes', savedAt: now.toISOString() })
    expect(toggleFavorite(added.data, offer(), now)).toEqual({ data: EMPTY_FAVORITES, saved: false })

    let data = EMPTY_FAVORITES
    for (let index = 0; index < MAX_FAVORITES + 5; index += 1) data = toggleFavorite(data, offer({ id: `id-${index}` }), now).data
    expect(data.items).toHaveLength(MAX_FAVORITES)
    expect(data.items[0]?.id).toBe(`id-${MAX_FAVORITES + 4}`)

    expect(parseFavorites('{')).toEqual(EMPTY_FAVORITES)
    expect(parseFavorites({ version: 1, items: [added.data.items[0], added.data.items[0], { id: 'x' }] }).items).toHaveLength(1)
  })
})

describe('affichage et partage', () => {
  it('compteur d’intérêt, expiration proche', () => {
    expect(interestLabel(0)).not.toBe(interestLabel(2))
    const now = Date.parse('2026-12-10T12:00:00.000Z')
    expect(expiresSoon('2026-12-11T12:00:00.000Z', now)).toBe(true)
    expect(expiresSoon('2026-12-30T12:00:00.000Z', now)).toBe(false)
  })

  it('adresse du site pour le partage', () => {
    expect(offerWebUrl(ID, 'https://entre-deux.test')).toBe(`https://entre-deux.test/taff/${ID}`)
    expect(offerShareText(offer())).toContain('Préparateur·rice de commandes')
  })
})
