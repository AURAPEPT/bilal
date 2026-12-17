/**
 * Écrans de la coquille hors navigation : configuration incomplète, profil illisible.
 */
import RefreshCw from 'lucide-react-native/icons/refresh-cw'
import Settings2 from 'lucide-react-native/icons/settings-2'
import TriangleAlert from 'lucide-react-native/icons/triangle-alert'
import { StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { EnvProblem } from '@/lib/env'
import { space, useTheme } from '@/theme'
import { Button, Card, LogoMark, Text } from '@/ui'

/**
 * Configuration incomplète (variables EXPO_PUBLIC_* manquantes ou invalides) : écran clair au
 * lieu d'un plantage. Ne montre que des NOMS de variables, jamais de valeur.
 */
export function ConfigErrorScreen({ problems }: { problems: EnvProblem[] }) {
  const { colors } = useTheme()
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]}>
      <View style={styles.content}>
        <LogoMark size={48} />
        <View style={styles.texts}>
          <Text eyebrow>Configuration</Text>
          <Text variant="title">L’appli n’est pas encore configurée</Text>
          <Text tone="muted">
            Il manque des réglages pour se connecter au serveur d’Entre-Deux. Si tu as installé l’appli depuis l’App Store,
            réessaie plus tard : ce n’est pas de ta faute.
          </Text>
        </View>
        <Card variant="flat">
          <View style={styles.row}>
            <Settings2 color={colors.muted} size={18} aria-hidden />
            <Text variant="bodyStrong">Pour l’équipe technique</Text>
          </View>
          {problems.map((problem) => (
            <Text key={problem.name} variant="meta" selectable>
              {problem.name} : {problem.reason}
            </Text>
          ))}
          <Text variant="meta">Voir .env.example et docs/SETUP.md.</Text>
        </Card>
      </View>
    </SafeAreaView>
  )
}

/** Profil illisible (réseau, compte supprimé ailleurs) : réessayer ou se déconnecter. */
export function GateErrorScreen({ onRetry, onSignOut, retrying }: { onRetry: () => void; onSignOut: () => void; retrying?: boolean }) {
  const { colors } = useTheme()
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.bg }]}>
      <View style={styles.content}>
        <View style={[styles.icon, { backgroundColor: colors.warningSoft }]}>
          <TriangleAlert color={colors.warning} size={28} aria-hidden />
        </View>
        <View style={styles.texts}>
          <Text variant="title">On n’arrive pas à charger ton profil</Text>
          <Text tone="muted">Vérifie ta connexion, puis réessaie. Si ça continue, déconnecte-toi et reconnecte-toi.</Text>
        </View>
        <Button label="Réessayer" icon={RefreshCw} onPress={onRetry} loading={retrying} loadingLabel="Chargement…" block />
        <Button label="Me déconnecter" variant="ghost" onPress={onSignOut} block />
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', padding: space[6], gap: space[6] },
  texts: { gap: space[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  icon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
