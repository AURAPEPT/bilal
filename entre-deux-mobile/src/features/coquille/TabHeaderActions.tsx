/**
 * Actions de l'en-tête des onglets : cloche des notifications (avec pastille) et avatar qui ouvre
 * « Mon espace ».
 *
 * iOS : éléments NATIFS de la barre de navigation (`Stack.Toolbar placement="right"`), donc dans
 * le verre du système sur iOS 26 et plus : on ne dessine aucun fond nous-mêmes.
 * Web (export de test) : `Stack.Toolbar` n'y produit rien, on pose `headerRight` à la place.
 *
 * À rendre dans l'écran racine de chaque onglet : `<TabHeaderActions />`.
 */
import Bell from 'lucide-react-native/icons/bell'
import { Stack, useRouter } from 'expo-router'
import { Platform, Pressable, StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { useBadges } from '@/lib/badges'
import { MIN_TOUCH, space } from '@/theme'
import { Avatar, IconButton, countLabel } from '@/ui'

export function notificationsLabel(count: number): string {
  if (count <= 0) return 'Notifications'
  return count === 1 ? 'Notifications, 1 non lue' : `Notifications, ${countLabel(count)} non lues`
}

function MonEspaceButton() {
  const router = useRouter()
  const { profile } = useAuth()
  const name = profile?.display_name ?? 'Mon espace'
  return (
    <Pressable
      onPress={() => router.push('/mon-espace')}
      accessibilityRole="button"
      accessibilityLabel="Mon espace"
      accessibilityHint="Profil, amis, paramètres et déconnexion."
      hitSlop={6}
      style={({ pressed }) => [styles.avatarButton, pressed ? styles.pressed : null]}
      testID="header-mon-espace"
    >
      <Avatar path={profile?.avatar_path} name={name} seed={profile?.username} size={32} />
    </Pressable>
  )
}

export function TabHeaderActions() {
  const router = useRouter()
  const { notifications } = useBadges()
  const badge = countLabel(notifications)

  if (Platform.OS === 'web') {
    return (
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.webRow}>
              <IconButton
                icon={Bell}
                accessibilityLabel={notificationsLabel(notifications)}
                badge={notifications}
                onPress={() => router.push('/notifications')}
                testID="header-notifications"
              />
              <MonEspaceButton />
            </View>
          ),
        }}
      />
    )
  }

  return (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button
        icon={notifications > 0 ? 'bell.badge' : 'bell'}
        accessibilityLabel={notificationsLabel(notifications)}
        onPress={() => router.push('/notifications')}
      >
        {badge ? <Stack.Toolbar.Badge>{badge}</Stack.Toolbar.Badge> : null}
      </Stack.Toolbar.Button>
      <Stack.Toolbar.View>
        <MonEspaceButton />
      </Stack.Toolbar.View>
    </Stack.Toolbar>
  )
}

const styles = StyleSheet.create({
  avatarButton: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  webRow: { flexDirection: 'row', alignItems: 'center', gap: space[1], paddingRight: space[2] },
})
