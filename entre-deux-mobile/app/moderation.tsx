// Propriétaire : MOBILE-SOCIAL
/**
 * Modération du membre : décisions qui le visent, contestation, contact.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import ShieldCheck from 'lucide-react-native/icons/shield-check'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function Moderation() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Modération" icon={ShieldCheck} heading="Cette page arrive bientôt" />
}
