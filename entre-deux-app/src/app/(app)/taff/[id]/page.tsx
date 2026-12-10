import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Page, PageHeader } from '@/components/shell'
import { OffersSkeleton } from '@/components/feed/feed-skeleton'
import { OfferCard } from '@/components/taff/offer-card'
import { OfferSafetyNotice } from '@/components/taff/offer-notices'
import { requireProfile } from '@/lib/auth'
import { getOffer } from '@/lib/offers/queries'

export const metadata: Metadata = { title: 'Bon plan' }

type Params = Promise<{ id: string }>

export default function OfferPage({ params }: { params: Params }) {
  return (
    <Page>
      <Suspense fallback={<OffersSkeleton count={1} />}>
        <OfferDetail params={params} />
      </Suspense>
    </Page>
  )
}

async function OfferDetail({ params }: { params: Params }) {
  await requireProfile()
  const { id } = await params
  const offer = await getOffer(id)
  if (!offer) notFound()

  return (
    <>
      <PageHeader title={offer.title} eyebrow="Bon plan taff" backHref="/taff" backLabel="Retour aux bons plans" />
      <div className="flex flex-col gap-4">
        <OfferCard offer={offer} detail />
        <OfferSafetyNotice offerId={offer.is_mine ? undefined : offer.id} />
      </div>
    </>
  )
}
