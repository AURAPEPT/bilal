'use client'

import { useCallback, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { loadMoreOffers } from '@/lib/actions/offers'
import { humanizeError } from '@/lib/errors'
import type { OfferCursor, OfferFilters, OfferView } from '@/lib/offers/types'
import { OfferCard } from './offer-card'

export type OfferListProps = {
  initial: OfferView[]
  nextCursor: OfferCursor | null
  filters: OfferFilters
  empty: ReactNode
}

/** Liste d'offres paginée par curseur (« Voir plus d'offres »). */
export function OfferList({ initial, nextCursor, filters, empty }: OfferListProps) {
  const [offers, setOffers] = useState(initial)
  const [cursor, setCursor] = useState(nextCursor)
  const [prevInitial, setPrevInitial] = useState(initial)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')

  if (initial !== prevInitial) {
    setPrevInitial(initial)
    setOffers(initial)
    setCursor(nextCursor)
    setError(null)
  }

  async function loadMore() {
    if (!cursor || loading) return
    setLoading(true)
    setError(null)
    try {
      const result = await loadMoreOffers(filters, cursor)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOffers((current) => {
        const seen = new Set(current.map((o) => o.id))
        return [...current, ...result.data.offers.filter((o) => !seen.has(o.id))]
      })
      setCursor(result.data.nextCursor)
      setAnnounce(`${result.data.offers.length} offres chargées.`)
    } catch (e) {
      setError(humanizeError(e))
    } finally {
      setLoading(false)
    }
  }

  const remove = useCallback((offerId: string) => {
    setOffers((current) => current.filter((o) => o.id !== offerId))
  }, [])

  if (offers.length === 0 && !cursor) return <>{empty}</>

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-4" aria-label="Bons plans" aria-busy={loading || undefined}>
        {offers.map((offer) => (
          <li key={offer.id}>
            <OfferCard offer={offer} onRemoved={remove} />
          </li>
        ))}
      </ul>
      <div className="flex flex-col items-center gap-2 pb-2">
        {error ? (
          <p className="text-center text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        ) : null}
        {cursor ? (
          <Button variant="secondary" onClick={loadMore} loading={loading} loadingText="Chargement…">
            {error ? 'Réessayer' : 'Voir plus d’offres'}
          </Button>
        ) : offers.length > 0 ? (
          <p className="py-2 text-sm text-muted">C’est tout pour l’instant. De nouveaux bons plans arrivent souvent.</p>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  )
}
