// Propriétaire : MOBILE-SOCIAL
/**
 * Paramètres : profil, compte (e-mail, données, suppression), comptes bloqués, apparence
 * (Auto / Sombre / Clair), modération, à propos (liens légaux, contact, version).
 */
import { useRouter } from 'expo-router'
import Ban from 'lucide-react-native/icons/ban'
import Info from 'lucide-react-native/icons/info'
import ShieldCheck from 'lucide-react-native/icons/shield-check'
import UserRound from 'lucide-react-native/icons/user-round'
import UserRoundCog from 'lucide-react-native/icons/user-round-cog'
import { StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { THEME_PREFERENCE_LABELS, space, useTheme, type ThemePreference } from '@/theme'
import { Card, Divider, ListItem, Screen, SegmentedControl, Text } from '@/ui'

const THEME_OPTIONS = (['auto', 'dark', 'light'] as const).map((value) => ({ value, label: THEME_PREFERENCE_LABELS[value] }))

export default function Settings() {
  const router = useRouter()
  const { user, profile } = useAuth()
  const { preference, setPreference } = useTheme()

  return (
    <Screen contentStyle={styles.content} testID="settings">
      <Card padded={false}>
        <ListItem
          icon={UserRound}
          title="Mon profil"
          subtitle="Photo, nom, pseudo, ville, ce que tu cherches"
          onPress={() => router.push('/parametres/profil')}
        />
        <Divider inset={52} />
        <ListItem
          icon={UserRoundCog}
          title="Mon compte"
          subtitle={user?.email ? `Connecté·e avec ${user.email}` : 'Données, suppression du compte'}
          onPress={() => router.push('/parametres/compte')}
        />
        <Divider inset={52} />
        <ListItem icon={Ban} title="Comptes bloqués" subtitle="Les membres que tu as bloqués" onPress={() => router.push('/parametres/bloques')} />
      </Card>

      <View style={styles.section}>
        <Text variant="heading">Apparence</Text>
        <SegmentedControl<ThemePreference>
          options={THEME_OPTIONS}
          value={preference}
          onChange={setPreference}
          accessibilityLabel="Apparence de l’appli"
        />
        <Text variant="meta">Auto suit le réglage de ton téléphone.</Text>
      </View>

      <Card padded={false}>
        <ListItem
          icon={ShieldCheck}
          title="Modération"
          subtitle="Décisions qui concernent ton compte"
          onPress={() => router.push('/moderation')}
        />
        <Divider inset={52} />
        <ListItem icon={Info} title="À propos" subtitle="Règles, infos légales, contact, version" onPress={() => router.push('/parametres/a-propos')} />
      </Card>

      {profile ? (
        <Text variant="meta" align="center">
          @{profile.username}
        </Text>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[6], paddingBottom: space[10] },
  section: { gap: space[2] },
})
