// Propriétaire : MOBILE-TAFF
/**
 * Taff : trois segments (docs/FONCTIONNALITES.md §4) :
 * - Offres : liste paginée, recherche (poste, ville), contrats, tri, favoris (sur l'appareil),
 *   « Publier un bon plan » → /taff/nouveau, détail → /taff/[id] ;
 * - Mon suivi : candidatures gardées sur l'appareil, rappels locaux de relance ;
 * - Outils : fiches pratiques, liste de contrôle, liens officiels datés.
 *
 * Paramètre facultatif `segment` (offres | suivi | outils) : ouvrir directement un segment,
 * par exemple après « Je postule, je le suis ».
 * Garde <TabHeaderActions /> (cloche + Mon espace) ; le premier enfant de chaque segment défile
 * (grand titre qui se réduit).
 */
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { TabHeaderActions } from '@/features/coquille/TabHeaderActions'
import { OutilsSegment } from '@/features/outils/OutilsSegment'
import { SuiviSegment } from '@/features/suivi/SuiviSegment'
import { OffersSegment } from '@/features/taff/OffersSegment'
import { SegmentedControl } from '@/ui'

export type TaffSegment = 'offres' | 'suivi' | 'outils'

const SEGMENTS = [
  { value: 'offres', label: 'Offres' },
  { value: 'suivi', label: 'Mon suivi' },
  { value: 'outils', label: 'Outils' },
] as const

function isSegment(value: unknown): value is TaffSegment {
  return value === 'offres' || value === 'suivi' || value === 'outils'
}

export default function TaffTab() {
  const params = useLocalSearchParams<{ segment?: string }>()
  const requested = Array.isArray(params.segment) ? params.segment[0] : params.segment
  const [segment, setSegment] = useState<TaffSegment>(isSegment(requested) ? requested : 'offres')
  // Un nouveau paramètre (navigation vers /taff?segment=suivi) change le segment affiché.
  const [lastRequested, setLastRequested] = useState(requested)
  if (requested !== lastRequested) {
    setLastRequested(requested)
    if (isSegment(requested)) setSegment(requested)
  }

  const header = (
    <SegmentedControl<TaffSegment> accessibilityLabel="Rubrique de Taff" options={SEGMENTS} value={segment} onChange={setSegment} testID="taff-segments" />
  )

  return (
    <>
      <TabHeaderActions />
      {segment === 'offres' ? <OffersSegment header={header} /> : null}
      {segment === 'suivi' ? <SuiviSegment header={header} /> : null}
      {segment === 'outils' ? <OutilsSegment header={header} /> : null}
    </>
  )
}
