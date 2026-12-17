import { Page, PageHeader } from '@/components/shell'
import { OffersSkeleton } from '@/components/feed/feed-skeleton'

export default function TaffLoading() {
  return (
    <Page>
      <PageHeader
        title="Bons plans taff"
        description="Intérim, CDD, CDI, alternance, saisonnier : les offres repérées par la communauté"
      />
      <OffersSkeleton />
    </Page>
  )
}
