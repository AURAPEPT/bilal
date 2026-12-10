/**
 * Retours haptiques de l'onglet Taff (expo-haptics) : légers, ponctuels, jamais en boucle
 * (docs/handoff/ECRANS.md §3). Sans effet sur le web ; une erreur du module est ignorée.
 */
import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

function run(effect: () => Promise<void>): void {
  if (Platform.OS === 'web') return
  effect().catch(() => undefined)
}

/** « Je suis intéressé·e », favori. */
export function hapticLight(): void {
  run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
}

/** Changement de statut d'une candidature, case cochée. */
export function hapticSelection(): void {
  run(() => Haptics.selectionAsync())
}

/** Embauche, publication réussie. */
export function hapticSuccess(): void {
  run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
}
