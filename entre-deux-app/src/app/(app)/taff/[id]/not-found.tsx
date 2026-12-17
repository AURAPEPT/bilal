import { SearchX } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { Page, PageHeader } from '@/components/shell'

export default function OfferNotFound() {
  return (
    <Page>
      <PageHeader title="Offre introuvable" backHref="/taff" backLabel="Retour aux bons plans" />
      <div className="py-6">
        <EmptyState
          icon={SearchX}
          tone="tangerine"
          title="Cette offre n’existe pas (ou plus)"
          description="Elle a peut-être expiré ou été supprimée. D’autres bons plans t’attendent."
          action={<Button href="/taff">Voir les bons plans</Button>}
        />
      </div>
    </Page>
  )
}
