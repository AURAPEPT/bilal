/**
 * Polices de la marque, embarquées dans l'appli (paquets @expo-google-fonts, fichiers .ttf
 * importés un par un pour ne pas embarquer les graisses inutiles).
 *
 * Chargées par `useAppFonts()` dans app/_layout.tsx : l'écran de lancement reste affiché tant
 * qu'elles ne sont pas prêtes.
 */
import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold'
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold'
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular'
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium'
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold'
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold'
import { Figtree_800ExtraBold } from '@expo-google-fonts/figtree/800ExtraBold'
import { useFonts } from 'expo-font'
import { fonts } from './tokens'

export const fontAssets = {
  [fonts.display]: BricolageGrotesque_800ExtraBold,
  [fonts.displayBold]: BricolageGrotesque_700Bold,
  [fonts.regular]: Figtree_400Regular,
  [fonts.medium]: Figtree_500Medium,
  [fonts.semibold]: Figtree_600SemiBold,
  [fonts.bold]: Figtree_700Bold,
  [fonts.extrabold]: Figtree_800ExtraBold,
}

/** `[chargées, erreur]` : en cas d'erreur, l'appli continue avec la police système. */
export function useAppFonts(): [boolean, Error | null] {
  return useFonts(fontAssets)
}
