// Propriétaire : MOBILE-SOCIAL
/**
 * À propos : version (expo-constants), pages légales, contact (openContactEmail).
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import Info from 'lucide-react-native/icons/info'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function About() {
  return <Placeholder owner="MOBILE-SOCIAL" title="À propos" icon={Info} heading="Cette page arrive bientôt" />
}
