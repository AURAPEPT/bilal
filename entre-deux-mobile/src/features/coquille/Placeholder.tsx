/**
 * Écran provisoire posé par le socle à chaque adresse prévue (docs/ARCHITECTURE.md §3), en
 * attendant l'écran réel de l'agent propriétaire. Le remplacer entièrement.
 */
import type { LucideIcon } from 'lucide-react-native'
import Construction from 'lucide-react-native/icons/construction'
import { EmptyState, Screen } from '@/ui'
import type { ScreenOwner } from './routes'

export type PlaceholderProps = {
  owner: ScreenOwner
  /** Titre de l'en-tête (laisser vide pour garder celui de la pile). */
  title?: string
  heading: string
  message?: string
  icon?: LucideIcon
}

export function Placeholder({ owner, title, heading, message, icon = Construction }: PlaceholderProps) {
  return (
    <Screen title={title} largeTitle={false}>
      <EmptyState icon={icon} title={heading} message={message ?? 'Cet écran arrive bientôt.'} testID={`placeholder-${owner}`} />
    </Screen>
  )
}
