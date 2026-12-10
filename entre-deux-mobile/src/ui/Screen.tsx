import { Stack } from 'expo-router'
import type { ReactElement, ReactNode } from 'react'
import { ScrollView, StyleSheet, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'
import { space, useTheme } from '@/theme'

export type ScreenProps = {
  children: ReactNode
  /**
   * Titre de la barre de navigation NATIVE (pose `Stack.Screen options.title`). L'en-tête
   * reste celui d'iOS (grand titre, verre système) : l'écran ne dessine pas d'en-tête lui-même.
   */
  title?: string
  /** Grand titre iOS qui se réduit au défilement (défaut : vrai si `title`). */
  largeTitle?: boolean
  /** Contenu défilant (défaut). `false` : vue fixe (listes virtualisées, carte, chat). */
  scroll?: boolean
  /** Marges intérieures de 16 points (défaut). */
  padded?: boolean
  /** Tirer pour actualiser. */
  refreshControl?: ReactElement<RefreshControlProps>
  /** Bords à protéger quand l'écran n'a ni en-tête ni barre d'onglets (défaut : aucun). */
  safeEdges?: Edge[]
  contentStyle?: StyleProp<ViewStyle>
  testID?: string
}

/**
 * Cadre d'écran : fond du thème, défilement avec insets automatiques sous l'en-tête et la barre
 * d'onglets natives (`contentInsetAdjustmentBehavior="automatic"`), clavier géré par iOS
 * (`automaticallyAdjustKeyboardInsets`). Le ScrollView est le premier enfant : c'est ce qui
 * permet au grand titre de se réduire au défilement.
 */
export function Screen({
  children,
  title,
  largeTitle,
  scroll = true,
  padded = true,
  refreshControl,
  safeEdges = [],
  contentStyle,
  testID,
}: ScreenProps) {
  const { colors } = useTheme()
  const options = title ? <Stack.Screen options={{ title, headerLargeTitleEnabled: largeTitle ?? true }} /> : null
  const inner = [padded ? styles.padded : null, contentStyle]

  if (!scroll) {
    return (
      <SafeAreaView edges={safeEdges} style={[styles.fill, { backgroundColor: colors.bg }]} testID={testID}>
        {options}
        <View style={[styles.fill, inner]}>{children}</View>
      </SafeAreaView>
    )
  }
  return (
    <>
      {options}
      <ScrollView
        testID={testID}
        style={[styles.fill, { backgroundColor: colors.bg }]}
        contentContainerStyle={[styles.content, inner]}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        refreshControl={refreshControl}
      >
        {safeEdges.length > 0 ? <SafeAreaView edges={safeEdges}>{children}</SafeAreaView> : children}
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, gap: space[4] },
  padded: { padding: space[4] },
})
