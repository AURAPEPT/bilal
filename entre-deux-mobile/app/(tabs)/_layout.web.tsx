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
import { useSegments } from 'expo-router'
import { Tabs } from 'expo-router/js-tabs'
import type { ColorValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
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
  // Sur le web, les onglets déjà visités restent montés et visibles sous l'onglet actif
  // (react-native-screens n'y masque rien) : on les retire de l'affichage, donc aussi de
  // l'arbre d'accessibilité, pour qu'un lecteur d'écran ou un test ne trouve qu'un écran.
  const focused = useSegments()[1]
  const insets = useSafeAreaInsets()
  return (
    <Tabs
      screenOptions={({ route }) => ({
        sceneStyle: focused && route.name !== focused ? { display: 'none' } : undefined,
        headerShown: false,
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.muted,
        // Barre un peu plus haute que celle par défaut (49) : avec la police d'Entre-Deux,
        // le libellé n'avait que 10 px et le bas des « g » et des « p » était coupé.
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 58 + insets.bottom },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14 },
        tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.accentInk },
      })}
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
