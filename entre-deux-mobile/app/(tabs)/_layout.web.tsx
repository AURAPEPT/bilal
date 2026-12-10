/**
 * Onglets de l'export WEB (cible de test des parcours Playwright, pas un produit) : barre JS en
 * bas, mêmes onglets et même ordre que la barre native (app/(tabs)/_layout.tsx). Sur le web,
 * `NativeTabs` dessine une barre flottante en haut qui recouvre l'en-tête sur un écran étroit.
 * Propriétaire : MOBILE-SOCLE.
 */
import BriefcaseBusiness from 'lucide-react-native/icons/briefcase-business'
import House from 'lucide-react-native/icons/house'
import MessagesSquare from 'lucide-react-native/icons/messages-square'
import SquarePlus from 'lucide-react-native/icons/square-plus'
import UsersRound from 'lucide-react-native/icons/users-round'
import type { LucideIcon } from 'lucide-react-native'
import { Tabs } from 'expo-router/js-tabs'
import type { ColorValue } from 'react-native'
import { useBadges } from '@/lib/badges'
import { fonts, useTheme } from '@/theme'

function icon(Icon: LucideIcon) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon color={typeof color === 'string' ? color : undefined} size={size} aria-hidden />
  }
}

export default function TabsLayoutWeb() {
  const { colors } = useTheme()
  const { messages } = useBadges()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line },
        tabBarLabelStyle: { fontFamily: fonts.semibold },
        tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.accentInk },
      }}
    >
      <Tabs.Screen name="fil" options={{ title: 'Fil', tabBarIcon: icon(House) }} />
      <Tabs.Screen name="taff" options={{ title: 'Taff', tabBarIcon: icon(BriefcaseBusiness) }} />
      <Tabs.Screen name="poster" options={{ title: 'Poster', tabBarIcon: icon(SquarePlus) }} />
      <Tabs.Screen
        name="messages"
        options={{ title: 'Messages', tabBarIcon: icon(MessagesSquare), tabBarBadge: messages > 0 ? (messages > 99 ? '99+' : messages) : undefined }}
      />
      <Tabs.Screen name="groupes" options={{ title: 'Groupes', tabBarIcon: icon(UsersRound) }} />
    </Tabs>
  )
}
