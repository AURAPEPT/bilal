// Propriétaire : MOBILE-SOCIAL
/**
 * Notifications dans l’appli (temps réel), ouvertes par la cloche de l’en-tête. Remettre useBadges().notifications à 0 en les lisant.
 * Écran provisoire du socle. Déclaré dans src/features/coquille/routes.ts (garde de session).
 */
import Bell from 'lucide-react-native/icons/bell'
import { Placeholder } from '@/features/coquille/Placeholder'

export default function Notifications() {
  return <Placeholder owner="MOBILE-SOCIAL" title="Notifications" icon={Bell} heading="Tes notifications arrivent bientôt" />
}
