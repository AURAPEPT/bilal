import { SearchX } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { Page, PageHeader } from '@/components/shell'

export default function PostNotFound() {
  return (
    <Page>
      <PageHeader title="Post introuvable" backHref="/fil" backLabel="Retour au fil" />
      <div className="py-6">
        <EmptyState
          icon={SearchX}
          tone="lilac"
          title="Ce post n’existe pas (ou plus)"
          description="Le lien est peut-être cassé, ou le post a été supprimé ou n’est visible que par certaines personnes."
          action={<Button href="/fil">Retour au fil</Button>}
        />
      </div>
    </Page>
  )
}
