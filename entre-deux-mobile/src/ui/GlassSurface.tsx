import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useIncreaseContrast, useReduceTransparency, useTheme } from '@/theme'

export type GlassSurfaceProps = {
  children?: ReactNode
  /**
   * `control` : boutons et icônes seulement (verre peu teinté).
   * `text` (défaut) : contient du texte important → verre fortement teinté de la couleur de
   * surface, pour rester lisible quel que soit le fond et le réglage de transparence d'iOS.
   */
  purpose?: 'control' | 'text'
  /** Réagit au toucher (iOS 26+). */
  interactive?: boolean
  style?: StyleProp<ViewStyle>
  testID?: string
}

/**
 * Vrai si le verre Liquid Glass peut être dessiné (iOS 26+, pas le web ni les iOS plus anciens).
 * `isGlassEffectAPIAvailable()` en plus : certaines bêtas d'iOS 26 n'ont pas l'API et
 * `GlassView` y planterait (doc du module, expo/expo#40911).
 */
export function canUseLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false
  try {
    return isLiquidGlassAvailable() && isGlassEffectAPIAvailable()
  } catch {
    return false
  }
}

/**
 * Surface « verre » pour les éléments FLOTTANTS seulement (toasts, barre de saisie des messages,
 * boutons flottants) ; jamais pour les cartes de contenu (choix de l'équipe : verre pour la
 * navigation et les contrôles, surfaces pleines pour le contenu).
 *
 * Repli sur une surface opaque du thème (bordure + ombre) :
 * - avant iOS 26 et sur le web (`isLiquidGlassAvailable()` faux) ;
 * - si « Réduire la transparence » est actif (`isLiquidGlassAvailable()` peut rester vrai) ;
 * - si « Augmenter le contraste » est actif.
 */
export function GlassSurface({ children, purpose = 'text', interactive = false, style, testID }: GlassSurfaceProps) {
  const { colors, shadows, name } = useTheme()
  const reduceTransparency = useReduceTransparency()
  const increaseContrast = useIncreaseContrast()
  const glass = canUseLiquidGlass() && !reduceTransparency && !increaseContrast

  if (!glass) {
    return (
      <View
        testID={testID}
        style={[
          styles.base,
          {
            backgroundColor: colors.surface,
            borderColor: increaseContrast ? colors.lineStrong : colors.line,
            borderWidth: increaseContrast ? 2 : 1,
            boxShadow: shadows.pop,
          },
          style,
        ]}
      >
        {children}
      </View>
    )
  }

  // Teinte : surface du thème à 88 % pour du texte, 30 % pour des contrôles seuls.
  const tint = purpose === 'text' ? `${colors.surface}E0` : `${colors.surface}4D`
  return (
    <GlassView
      testID={testID}
      glassEffectStyle="regular"
      colorScheme={name}
      tintColor={tint}
      isInteractive={interactive}
      style={[styles.base, style]}
    >
      {children}
    </GlassView>
  )
}

const styles = StyleSheet.create({
  base: { borderRadius: 24, overflow: 'hidden' },
})
