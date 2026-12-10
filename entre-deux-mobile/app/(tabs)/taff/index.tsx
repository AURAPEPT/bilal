// Propriétaire : MOBILE-FIL
/**
 * Taff : liste des offres, filtres par contrat, bouton « Publier une offre » → /taff/nouveau.
 * Écran provisoire du socle : garder <TabHeaderActions /> (cloche + Mon espace) et le premier
 * enfant défilant (grand titre qui se réduit).
 */
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business'
import { Placeholder } from '@/features/coquille/Placeholder'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'

export default function TaffTab() {
  return (
    <>
      <TabHeaderActions />
      <Placeholder owner="MOBILE-FIL" icon={BriefcaseBusiness} heading="Les offres arrivent bientôt" message="Intérim, CDD, CDI, alternance, saisonnier : les offres partagées par les membres s’afficheront ici." />
    </>
  )
}
