// Propriétaire : MOBILE-FIL
/**
 * Fil : posts des membres, filtres par catégorie (Astuce, Discut’, Sortie, Moral), pagination par curseur.
 * Écran provisoire du socle : garder <TabHeaderActions /> (cloche + Mon espace) et le premier
 * enfant défilant (grand titre qui se réduit).
 */
import House from 'lucide-react-native/icons/house'
import { Placeholder } from '@/features/coquille/Placeholder'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'

export default function FilTab() {
  return (
    <>
      <TabHeaderActions />
      <Placeholder owner="MOBILE-FIL" icon={House} heading="Le fil arrive bientôt" message="Astuces, discussions, sorties et moral : les posts des membres s’afficheront ici." />
    </>
  )
}
