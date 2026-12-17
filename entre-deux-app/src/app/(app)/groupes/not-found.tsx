import { SearchX } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'

export default function GroupNotFound() {
  return (
    <div className="mx-auto w-full max-w-feed px-4 py-10 md:px-6">
      <EmptyState
        icon={SearchX}
        title="Ce groupe n’existe pas (ou plus)"
        description="Le lien est peut-être cassé, ou le groupe a été supprimé."
        action={
          <Button href="/groupes" variant="secondary">
            Voir les groupes
          </Button>
        }
      />
    </div>
  )
}
