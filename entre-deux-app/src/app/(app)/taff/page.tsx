import { Suspense } from 'react'
import type { Metadata } from 'next'
import { BriefcaseBusiness, CheckCircle2, Plus, SearchX } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { Page, PageHeader } from '@/components/shell'
import { OffersSkeleton } from '@/components/feed/feed-skeleton'
import { OfferFiltersBar, taffHref } from '@/components/taff/offer-filters'
import { OfferList } from '@/components/taff/offer-list'
import { OfferSafetyNotice } from '@/components/taff/offer-notices'
import { requireProfile } from '@/lib/auth'
import { Constants } from '@/lib/database.types'
import { getOffers, sanitizeSearch } from '@/lib/offers/queries'
import type { ContractType, OfferFilters } from '@/lib/offers/types'

export const metadata: Metadata = { title: 'Bons plans taff' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function parseFilters(params: Record<string, string | string[] | undefined>): OfferFilters {
  const contract = first(params.contrat)
  const q = sanitizeSearch(first(params.q))
  const city = sanitizeSearch(first(params.ville), 50)
  return {
    ...((Constants.public.Enums.contract_type as readonly string[]).includes(contract ?? '')
      ? { contract: contract as ContractType }
      : {}),
    ...(q ? { q } : {}),
    ...(city ? { city } : {}),
    sort: first(params.tri) === 'expiration' ? 'expiration' : 'recent',
  }
}

const HEADER = {
  title: 'Bons plans taff',
  description: 'Intérim, CDD, CDI, alternance, saisonnier : les offres repérées par la communauté',
}

export default function TaffPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page>
      <PageHeader
        {...HEADER}
        actions={
          <Button href="/taff/nouveau" icon={Plus} size="sm">
            Publier
            <span className="sr-only"> un bon plan</span>
          </Button>
        }
      />
      <div className="flex flex-col gap-4">
        <OfferSafetyNotice />
        <Suspense fallback={<OffersSkeleton />}>
          <Offers searchParams={searchParams} />
        </Suspense>
      </div>
    </Page>
  )
}

async function Offers({ searchParams }: { searchParams: SearchParams }) {
  await requireProfile()
  const params = await searchParams
  const filters = parseFilters(params)
  const { offers, nextCursor } = await getOffers(filters)
  const published = first(params.publiee) === '1'
  const filtered = Boolean(filters.contract || filters.q || filters.city)

  return (
    <>
      {published ? (
        <p
          className="flex items-center gap-2 rounded-card border border-line bg-success-soft px-4 py-3 text-sm font-semibold text-success"
          role="status"
        >
          <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
          Ton bon plan est publié. Merci pour le coup de main !
        </p>
      ) : null}

      <OfferFiltersBar filters={filters} />

      <OfferList
        initial={offers}
        nextCursor={nextCursor}
        filters={filters}
        empty={
          filtered ? (
            <EmptyState
              icon={SearchX}
              tone="tangerine"
              title="Aucun bon plan avec ces filtres"
              description="Élargis ta recherche ou repasse plus tard : de nouvelles offres arrivent souvent."
              action={
                <Button variant="secondary" href={taffHref({ sort: filters.sort })}>
                  Effacer les filtres
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={BriefcaseBusiness}
              tone="mint"
              title="Pas encore de bon plan"
              description="Tu as repéré une offre sérieuse ? Partage-la : elle peut changer la semaine de quelqu’un."
              action={
                <Button href="/taff/nouveau" icon={Plus}>
                  Publier un bon plan
                </Button>
              }
            />
          )
        }
      />
    </>
  )
}
