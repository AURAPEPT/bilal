/**
 * Barre d'onglets NATIVE (UITabBarController sur iOS, Liquid Glass sur iOS 26+) :
 * `NativeTabs` d'Expo Router, icônes SF Symbols (Material Symbols sur Android).
 *
 * - « Poster » est l'onglet `prominent` : sur iOS 27+, il a sa propre surface et reste visible
 *   quand la barre se réduit. Sans effet avant iOS 27 (onglet ordinaire) ; une seule fois
 *   par barre. Son écran EST le formulaire de création (pas une modale).
 * - Pas de `backgroundColor` / `blurEffect` : sans effet avec Liquid Glass, la barre suit le système.
 * - Pastille de l'onglet Messages : `useBadges().messages`.
 *
 * Chaque onglet est une pile (`app/(tabs)/<onglet>/_layout.tsx`) pour avoir l'en-tête natif à
 * grand titre ; les écrans de détail sont poussés sur la pile racine (src/features/coquille/routes.ts).
 * Propriétaire : MOBILE-SOCLE.
 */
import { NativeTabs } from 'expo-router/native-tabs'
import { useBadges } from '@/lib/badges'
import { fonts, useTheme } from '@/theme'
import { countLabel } from '@/ui'

export default function TabsLayout() {
  const { colors } = useTheme()
  const { messages } = useBadges()
  const messagesBadge = countLabel(messages)

  return (
    <NativeTabs tintColor={colors.accentText} badgeBackgroundColor={colors.accent} minimizeBehavior="onScrollDown" labelStyle={{ fontFamily: fonts.semibold }}>
      <NativeTabs.Trigger name="fil">
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
        <NativeTabs.Trigger.Label>Fil</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="taff">
        <NativeTabs.Trigger.Icon sf={{ default: 'briefcase', selected: 'briefcase.fill' }} md="work" />
        <NativeTabs.Trigger.Label>Taff</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="poster" prominent accessibilityLabel="Poster : créer une publication">
        <NativeTabs.Trigger.Icon sf="plus" md="add" />
        <NativeTabs.Trigger.Label>Poster</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="messages"
        accessibilityLabel={messages > 0 ? `Messages, ${messages === 1 ? '1 conversation non lue' : `${messagesBadge} conversations non lues`}` : 'Messages'}
      >
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} md="chat" />
        <NativeTabs.Trigger.Label>Messages</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!messagesBadge}>{messagesBadge ?? ''}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="groupes">
        <NativeTabs.Trigger.Icon sf={{ default: 'person.3', selected: 'person.3.fill' }} md="groups" />
        <NativeTabs.Trigger.Label>Groupes</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
