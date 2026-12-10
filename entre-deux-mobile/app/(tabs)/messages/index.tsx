// Propriétaire : MOBILE-SOCIAL
/**
 * Messages : liste des conversations (temps réel), pastille via useBadges().messages.
 * Écran provisoire du socle : garder <TabHeaderActions /> (cloche + Mon espace) et le premier
 * enfant défilant (grand titre qui se réduit).
 */
import MessagesSquare from 'lucide-react-native/icons/messages-square'
import { Placeholder } from '@/features/coquille/Placeholder'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'

export default function MessagesTab() {
  return (
    <>
      <TabHeaderActions />
      <Placeholder owner="MOBILE-SOCIAL" icon={MessagesSquare} heading="Tes messages arrivent bientôt" message="Tes conversations privées et de groupe s’afficheront ici." />
    </>
  )
}
