/**
 * En-têtes natifs communs (pile racine et piles des onglets).
 *
 * Avec Liquid Glass (iOS 26+), la barre de navigation est celle du système : verre, police et
 * couleurs adaptées au contenu qui passe dessous. On ne force alors ni fond, ni couleur, ni police
 * (choix de l'équipe : le verre pour la navigation, l'identité Entre-Deux dans le contenu).
 * Avant iOS 26 et sur le web : polices et couleurs de la marque, fond du thème.
 */
import { Stack, type NativeStackNavigationOptions } from 'expo-router'
import { useMemo } from 'react'
import { Platform } from 'react-native'
import { fonts, useTheme } from '@/theme'
import { canUseLiquidGlass } from '@/ui'

export function useNativeHeaderOptions(): NativeStackNavigationOptions {
  const { colors } = useTheme()
  return useMemo(() => {
    const systemHeader = canUseLiquidGlass()
    return {
      headerBackButtonDisplayMode: 'minimal',
      headerShadowVisible: false,
      headerLargeTitleShadowVisible: false,
      contentStyle: { backgroundColor: colors.bg },
      ...(systemHeader
        ? {}
        : {
            headerTintColor: colors.ink,
            headerTitleStyle: { fontFamily: fonts.displayBold, color: colors.ink },
            headerLargeTitleStyle: { fontFamily: fonts.display, color: colors.ink },
          }),
    }
  }, [colors])
}

/**
 * Pile d'un onglet : un seul écran (`index`), titre en grand sur iOS qui se réduit au défilement
 * (le premier enfant de l'écran doit être un ScrollView / FlatList : voir `Screen`).
 */
export function TabStack({ title }: { title: string }) {
  const headerOptions = useNativeHeaderOptions()
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ title, headerLargeTitleEnabled: Platform.OS === 'ios' }} />
    </Stack>
  )
}
