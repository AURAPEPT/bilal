// Propriétaire : MOBILE-FIL
/**
 * Poster (onglet `prominent`) : CET écran est le formulaire de création de post (texte, catégorie,
 * jusqu’à 4 photos ou 1 vidéo via src/lib/media.ts). Après publication : vider le formulaire,
 * invalider `queryKeys.feed.all`, puis revenir au fil avec `router.navigate('/fil')`.
 * Écran provisoire du socle : garder <TabHeaderActions /> (cloche + Mon espace) et le premier
 * enfant défilant (grand titre qui se réduit).
 */
import SquarePen from 'lucide-react-native/icons/square-pen'
import { Placeholder } from '@/features/coquille/Placeholder'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'

export default function PosterTab() {
  return (
    <>
      <TabHeaderActions />
      <Placeholder owner="MOBILE-FIL" icon={SquarePen} heading="Le formulaire arrive bientôt" message="Tu pourras partager une astuce, lancer une discussion ou proposer une sortie." />
    </>
  )
}
