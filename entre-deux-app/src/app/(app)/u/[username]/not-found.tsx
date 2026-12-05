import { UserX } from 'lucide-react'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

export default function ProfileNotFound() {
  return (
    <Page>
      <h1 className="sr-only">Profil introuvable</h1>
      <EmptyState
        icon={UserX}
        tone="lilac"
        title="Ce profil est introuvable"
        description="Le compte n’existe pas, a été supprimé, ou n’est pas visible pour toi."
        action={
          <Button href="/amis?onglet=trouver" variant="secondary">
            Trouver des gens
          </Button>
        }
        className="py-16"
      />
    </Page>
  )
}
