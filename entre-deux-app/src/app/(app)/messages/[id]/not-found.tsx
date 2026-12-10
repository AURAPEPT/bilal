import { MessageCircleOff } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'

export default function ConversationNotFound() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center px-4 py-10 lg:h-shell">
      <EmptyState
        icon={MessageCircleOff}
        title="Cette conversation n’existe pas (ou plus)"
        description="Le lien est peut-être cassé, ou tu ne fais plus partie de cette conversation."
        action={
          <Button href="/messages" variant="secondary">
            Retour aux messages
          </Button>
        }
      />
    </div>
  )
}
