import type { LucideIcon } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Animated, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native'
import { radii, space, useReduceMotion, useTheme } from '@/theme'
import { Button, type ButtonProps } from './Button'
import { Text } from './Text'

export type EmptyStateProps = {
  title: string
  message?: string
  icon?: LucideIcon
  /** Action proposée (ex. « Écrire le premier post »). */
  action?: Pick<ButtonProps, 'label' | 'onPress' | 'icon' | 'variant'>
  testID?: string
}

/** État vide ou d'erreur : icône dans une pastille, titre, texte, action facultative. */
export function EmptyState({ title, message, icon: Icon, action, testID }: EmptyStateProps) {
  const { colors } = useTheme()
  return (
    <View style={styles.empty} testID={testID}>
      {Icon ? (
        <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
          <Icon color={colors.accentText} size={28} aria-hidden />
        </View>
      ) : null}
      <Text variant="heading" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="body" tone="muted" align="center">
          {message}
        </Text>
      ) : null}
      {action ? <Button {...action} /> : null}
    </View>
  )
}

export type SkeletonProps = {
  width?: DimensionValue
  height?: number
  /** Rayon (défaut 12) ; `radius="pill"` pour une pilule. */
  radius?: number | 'pill'
  style?: StyleProp<ViewStyle>
}

/**
 * Bloc de chargement. Pulsation douce, coupée si « Réduire les animations » est actif.
 * Masqué pour VoiceOver : annoncer le chargement ailleurs (ex. texte « Chargement… »).
 */
export function Skeleton({ width = '100%', height = 16, radius = 12, style }: SkeletonProps) {
  const { colors } = useTheme()
  const reduceMotion = useReduceMotion()
  const [opacity] = useState(() => new Animated.Value(1))
  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [opacity, reduceMotion])
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width, height, borderRadius: radius === 'pill' ? radii.pill : radius, backgroundColor: colors.surface3, opacity },
        style,
      ]}
    />
  )
}

/** Filet de séparation. */
export function Divider({ inset = 0, style }: { inset?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme()
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: inset }, style]} />
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: space[3], paddingVertical: space[10], paddingHorizontal: space[6] },
  emptyIcon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
