import type { LucideIcon } from 'lucide-react-native'
import ChevronRight from 'lucide-react-native/icons/chevron-right'
import type { ReactNode } from 'react'
import { Pressable, Switch as RNSwitch, StyleSheet, View, type SwitchProps as RNSwitchProps } from 'react-native'
import { MIN_TOUCH, space, useTheme } from '@/theme'
import { Text } from './Text'

export type ListItemProps = {
  title: string
  subtitle?: string
  /** Icône à gauche, ou élément (avatar…). */
  icon?: LucideIcon
  leading?: ReactNode
  /** Élément à droite (valeur, interrupteur…). Par défaut : chevron si `onPress`. */
  trailing?: ReactNode
  onPress?: () => void
  /** Action destructive (texte rouge : « Supprimer mon compte »). */
  destructive?: boolean
  /** `link` pour une page externe (VoiceOver dit « lien »). */
  role?: 'button' | 'link'
  accessibilityHint?: string
  testID?: string
}

/** Ligne de liste (menus, paramètres). Hauteur ≥ 52 points. */
export function ListItem({
  title,
  subtitle,
  icon: Icon,
  leading,
  trailing,
  onPress,
  destructive = false,
  role = 'button',
  accessibilityHint,
  testID,
}: ListItemProps) {
  const { colors } = useTheme()
  const tint = destructive ? colors.danger : colors.ink
  const content = (
    <>
      {leading ?? (Icon ? <Icon color={tint} size={22} aria-hidden /> : null)}
      <View style={styles.texts}>
        <Text variant="bodyStrong" style={{ color: tint }}>
          {title}
        </Text>
        {subtitle ? <Text variant="meta">{subtitle}</Text> : null}
      </View>
      {trailing ?? (onPress ? <ChevronRight color={colors.muted} size={20} aria-hidden /> : null)}
    </>
  )
  if (!onPress) {
    return (
      <View style={styles.row} testID={testID} accessible accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}>
        {content}
      </View>
    )
  }
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}
    >
      {content}
    </Pressable>
  )
}

export type SwitchProps = Omit<RNSwitchProps, 'trackColor' | 'thumbColor' | 'ios_backgroundColor'> & {
  /** Obligatoire : l'interrupteur seul n'a pas de texte. */
  accessibilityLabel: string
}

/** Interrupteur NATIF d'iOS (UISwitch), teinté corail quand il est activé. */
export function Switch({ accessibilityLabel, ...props }: SwitchProps) {
  const { colors } = useTheme()
  return (
    <RNSwitch
      accessibilityLabel={accessibilityLabel}
      trackColor={{ false: colors.surface3, true: colors.accent }}
      ios_backgroundColor={colors.surface3}
      {...props}
    />
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[2],
  },
  texts: { flex: 1, gap: 2 },
})
