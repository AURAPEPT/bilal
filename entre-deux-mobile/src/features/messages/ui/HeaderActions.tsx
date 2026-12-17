// Propriétaire : MOBILE-SOCIAL
/**
 * Boutons de la barre de navigation d'un écran SOCIAL (nouveau message, menu « … »).
 * iOS : éléments NATIFS (`Stack.Toolbar`), dans le verre du système sur iOS 26 et plus.
 * Web (export de test) : `headerLeft` / `headerRight` avec des IconButton, comme
 * TabHeaderActions du socle.
 */
import type { LucideIcon } from 'lucide-react-native'
import { Stack } from 'expo-router'
import type { ComponentProps } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { space } from '@/theme'
import { IconButton } from '@/ui'

type ToolbarIcon = ComponentProps<typeof Stack.Toolbar.Button>['icon']

export type HeaderAction = {
  key: string
  label: string
  hint?: string
  /** Symbole SF (iOS). */
  sf: ToolbarIcon
  /** Icône Lucide (web). */
  icon: LucideIcon
  onPress: () => void
  disabled?: boolean
}

export function HeaderActions({ actions, placement = 'right' }: { actions: HeaderAction[]; placement?: 'left' | 'right' }) {
  if (Platform.OS === 'web') {
    const render = () => (
      <View style={styles.row}>
        {actions.map((action) => (
          <IconButton
            key={action.key}
            icon={action.icon}
            accessibilityLabel={action.label}
            onPress={action.onPress}
            disabled={action.disabled}
            testID={`header-${action.key}`}
          />
        ))}
      </View>
    )
    return <Stack.Screen options={placement === 'left' ? { headerLeft: render } : { headerRight: render }} />
  }
  return (
    <Stack.Toolbar placement={placement}>
      {actions.map((action) => (
        <Stack.Toolbar.Button
          key={action.key}
          icon={action.sf}
          accessibilityLabel={action.label}
          accessibilityHint={action.hint}
          disabled={action.disabled}
          onPress={action.onPress}
        />
      ))}
    </Stack.Toolbar>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingHorizontal: space[2] },
})
