import { MessageCircle } from 'lucide-react'
import { EmptyState } from '@/components/ui'

/** Volet droit de /messages sur grand écran, sans conversation ouverte (caché sur mobile). */
export function MessagesPlaceholder() {
  return (
    <div className="hidden h-shell items-center justify-center p-8 lg:flex">
      <EmptyState
        icon={MessageCircle}
        title="Choisis une conversation"
        description="Retrouve tes échanges à gauche, ou écris à un·e ami·e avec « Nouveau message »."
      />
    </div>
  )
}
