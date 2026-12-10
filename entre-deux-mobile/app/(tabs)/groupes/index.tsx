// Propriétaire : MOBILE-SOCIAL
/**
 * Groupes : communautés (liste, rejoindre), bouton « Créer un groupe » → /groupes/nouveau.
 * Écran provisoire du socle : garder <TabHeaderActions /> (cloche + Mon espace) et le premier
 * enfant défilant (grand titre qui se réduit).
 */
import UsersRound from 'lucide-react-native/icons/users-round'
import { Placeholder } from '@/features/coquille/Placeholder'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'

export default function GroupesTab() {
  return (
    <>
      <TabHeaderActions />
      <Placeholder owner="MOBILE-SOCIAL" icon={UsersRound} heading="Les groupes arrivent bientôt" message="Rejoins des groupes autour de ton secteur, de ta ville ou de ta recherche." />
    </>
  )
}
