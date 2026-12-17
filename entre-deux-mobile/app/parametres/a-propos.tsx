// Propriétaire : MOBILE-SOCIAL
/**
 * À propos : règles et pages légales du site (navigateur intégré, https uniquement),
 * signalement d'un contenu illicite (page publique /signaler du site), contact
 * (EXPO_PUBLIC_CONTACT_EMAIL, règle 1.2 de l'App Store), version de l'appli.
 */
import Constants from 'expo-constants'
import BookOpen from 'lucide-react-native/icons/book-open'
import Cookie from 'lucide-react-native/icons/cookie'
import FileText from 'lucide-react-native/icons/file-text'
import Flag from 'lucide-react-native/icons/flag'
import Lock from 'lucide-react-native/icons/lock'
import Mail from 'lucide-react-native/icons/mail'
import Scale from 'lucide-react-native/icons/scale'
import { StyleSheet, View } from 'react-native'
import { envResult } from '@/lib/env'
import { openContactEmail, openExternal, openSitePage, type SitePage } from '@/lib/links'
import { space } from '@/theme'
import { Card, Divider, ListItem, LogoMark, Screen, Text } from '@/ui'

const LEGAL: { page: SitePage; label: string; icon: typeof FileText }[] = [
  { page: 'regles', label: 'Règles de la communauté', icon: BookOpen },
  { page: 'cgu', label: 'Conditions d’utilisation', icon: FileText },
  { page: 'confidentialite', label: 'Politique de confidentialité', icon: Lock },
  { page: 'cookies', label: 'Cookies', icon: Cookie },
  { page: 'mentionsLegales', label: 'Mentions légales', icon: Scale },
]

/** « 1.0.0 (12) » : version de l'appli et numéro de build iOS s'il est connu. */
function appVersionLabel(version: string | null | undefined, build: string | null | undefined): string {
  if (!version) return 'inconnue'
  return build ? `${version} (${build})` : version
}

export default function About() {
  const version = appVersionLabel(Constants.expoConfig?.version, Constants.expoConfig?.ios?.buildNumber)
  const contact = envResult.ok ? envResult.env.contactEmail : null
  const reportUrl = envResult.ok ? `${envResult.env.siteUrl}/signaler` : null

  return (
    <Screen largeTitle={false} contentStyle={styles.content} testID="about">
      <View style={styles.brand}>
        <LogoMark size={48} />
        <Text variant="heading">Entre-Deux</Text>
        <Text variant="meta" align="center">
          Version {version}
        </Text>
      </View>

      <View style={styles.section}>
        <Text variant="heading">Règles et infos légales</Text>
        <Card padded={false}>
          {LEGAL.map((link, index) => (
            <View key={link.page}>
              {index > 0 ? <Divider inset={52} /> : null}
              <ListItem icon={link.icon} title={link.label} role="link" accessibilityHint="S’ouvre dans le navigateur." onPress={() => void openSitePage(link.page)} />
            </View>
          ))}
        </Card>
      </View>

      <View style={styles.section}>
        <Text variant="heading">Contact</Text>
        <Card padded={false}>
          <ListItem
            icon={Mail}
            title="Nous écrire"
            subtitle={contact ?? undefined}
            accessibilityHint="Ouvre ton application de mail."
            onPress={() => void openContactEmail('Entre-Deux (appli iPhone)')}
          />
          {reportUrl ? (
            <>
              <Divider inset={52} />
              <ListItem
                icon={Flag}
                title="Signaler un contenu illicite"
                subtitle="Formulaire ouvert à tous, même sans compte"
                role="link"
                accessibilityHint="S’ouvre dans le navigateur."
                onPress={() => void openExternal(reportUrl)}
              />
            </>
          ) : null}
        </Card>
        <Text variant="meta">
          Pour signaler un post, un message ou un membre, utilise plutôt « Signaler » dans son menu : c’est plus rapide.
        </Text>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[6], paddingBottom: space[10] },
  brand: { alignItems: 'center', gap: space[1], paddingVertical: space[2] },
  section: { gap: space[2] },
})
