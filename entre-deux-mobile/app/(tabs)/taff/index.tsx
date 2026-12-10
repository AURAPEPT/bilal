// Propriétaire : MOBILE-TAFF
/**
 * Taff : trois segments (docs/FONCTIONNALITES.md §4) :
 * - Offres : liste, filtres (contrat, ville, mot), favoris (sur l'appareil), « Publier une offre »
 *   → /taff/nouveau, détail → /taff/[id] ;
 * - Mon suivi : candidatures gardées sur l'appareil (AsyncStorage), rappels locaux
 *   (expo-notifications, autorisation demandée au premier rappel, jamais au lancement) ;
 * - Outils : fiches pratiques (src/features/outils/content.ts), liens officiels datés.
 *
 * Écran provisoire du socle : garder <TabHeaderActions /> (cloche + Mon espace) et le premier
 * enfant défilant (grand titre qui se réduit). Modules déjà installés pour cet onglet :
 * expo-notifications, expo-haptics, expo-clipboard, expo-sharing.
 */
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business'
import ClipboardList from 'lucide-react-native/icons/clipboard-list'
import Wrench from 'lucide-react-native/icons/wrench'
import { useState } from 'react'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'
import { EmptyState, Screen, SegmentedControl } from '@/ui'

type Segment = 'offres' | 'suivi' | 'outils'

const SEGMENTS = [
  { value: 'offres', label: 'Offres' },
  { value: 'suivi', label: 'Mon suivi' },
  { value: 'outils', label: 'Outils' },
] as const

const CONTENT = {
  offres: {
    icon: BriefcaseBusiness,
    title: 'Les offres arrivent bientôt',
    message: 'Intérim, CDD, CDI, alternance, saisonnier : les offres partagées par les membres s’afficheront ici.',
  },
  suivi: {
    icon: ClipboardList,
    title: 'Ton suivi arrive bientôt',
    message: 'Tu pourras suivre tes candidatures et programmer tes relances. Tout restera sur ton téléphone.',
  },
  outils: {
    icon: Wrench,
    title: 'Les outils arrivent bientôt',
    message: 'CV, lettre, entretien, relance : des fiches courtes et des liens vers les sites officiels.',
  },
} as const

export default function TaffTab() {
  const [segment, setSegment] = useState<Segment>('offres')
  const content = CONTENT[segment]
  return (
    <>
      <TabHeaderActions />
      <Screen>
        <SegmentedControl<Segment> accessibilityLabel="Rubrique de Taff" options={SEGMENTS} value={segment} onChange={setSegment} testID="taff-segments" />
        <EmptyState icon={content.icon} title={content.title} message={content.message} testID="placeholder-MOBILE-TAFF" />
      </Screen>
    </>
  )
}
