/**
 * Carte « Besoin de parler ? » : lignes d'écoute gratuites et numéros d'urgence, vérifiés sur
 * les sites officiels (lines.ts), avec appel en un geste. Ton doux : on propose, on ne s'alarme pas.
 *
 * Contrat (docs/handoff/V1_1.md § 4) : `<SupportCard compact? />`
 * - complet (Outils) : chaque ligne avec ses horaires, le tchat de Fil Santé Jeunes, les urgences ;
 * - `compact` (Poster quand « Moral » est choisi, détail d'un post Moral, fil) : deux boutons
 *   d'appel et les urgences, en quelques lignes.
 * Aucun suivi : rien n'est enregistré ni envoyé quand on appelle.
 */
import HeartHandshake from 'lucide-react-native/icons/heart-handshake'
import MessageCircle from 'lucide-react-native/icons/message-circle'
import Phone from 'lucide-react-native/icons/phone'
import { Alert, StyleSheet, View } from 'react-native'
import { openExternal } from '@/lib/links'
import { space, useTheme } from '@/theme'
import { Button, Card, Chip, Divider, Text } from '@/ui'
import { callSupportNumber } from './call'
import { EMERGENCY_LINES, FIL_SANTE_JEUNES_CHAT, LISTENING_LINES, SUPPORT_VERIFIED_ON, type SupportLine } from './lines'

export type SupportCardProps = {
  /** Version courte (deux boutons d'appel, urgences sur une ligne). */
  compact?: boolean
  testID?: string
}

const verifiedFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

/** « Numéros vérifiés le 11 décembre 2026 sur les sites officiels. » */
export function supportVerifiedLabel(day: string = SUPPORT_VERIFIED_ON): string {
  const [year, month, date] = day.split('-').map(Number)
  return `Numéros vérifiés le ${verifiedFormat.format(new Date(year ?? 2026, (month ?? 1) - 1, date ?? 1))} sur les sites officiels.`
}

/** Libellé du bouton (lu par VoiceOver) : « Appeler Fil Santé Jeunes, 0 800 235 236 ». */
export function callLabel(line: SupportLine): string {
  return line.channel === 'sms' ? `Envoyer un SMS au ${line.display}` : `Appeler ${line.name.split(',')[0]}, ${line.display}`
}

/**
 * Appelle (ou ouvre les SMS) ; si ce n'est pas possible ici (pas de téléphone), affiche le numéro
 * dans une alerte native. Pas de toast : la carte doit marcher partout, même hors ToastProvider.
 */
async function call(line: SupportLine): Promise<void> {
  const outcome = await callSupportNumber(line.number, line.channel)
  if (outcome === 'opened') return
  Alert.alert(
    line.name,
    line.channel === 'sms' ? `Envoie un SMS au ${line.display} depuis un téléphone.` : `Compose le ${line.display} depuis un téléphone.`,
  )
}

function LineRow({ line, onCall }: { line: SupportLine; onCall: (line: SupportLine) => void }) {
  return (
    <View style={styles.line} testID={`support-line-${line.id}`}>
      <Text variant="bodyStrong">{line.name}</Text>
      <Text variant="meta" tone="ink">
        {line.description}
      </Text>
      <Text variant="micro" tone="muted">
        {[line.hours, line.cost].filter(Boolean).join(' · ')}
      </Text>
      <Button
        label={`${line.channel === 'sms' ? 'SMS au' : 'Appeler le'} ${line.display}`}
        icon={line.channel === 'sms' ? MessageCircle : Phone}
        variant="secondary"
        size="sm"
        onPress={() => onCall(line)}
        accessibilityHint={callLabel(line)}
        testID={`support-call-${line.id}`}
        style={styles.callButton}
      />
    </View>
  )
}

export function SupportCard({ compact = false, testID = 'support-card' }: SupportCardProps) {
  const { colors } = useTheme()
  const header = (
    <View style={styles.header}>
      <View style={[styles.icon, { backgroundColor: colors.lilacSoft }]}>
        <HeartHandshake color={colors.lilacInk} size={22} aria-hidden />
      </View>
      <View style={styles.flex}>
        <Text variant="heading">Besoin de parler ?</Text>
        <Text variant="meta">
          {compact
            ? 'Des gens formés t’écoutent, gratuitement.'
            : 'Si ça pèse en ce moment, tu n’as pas à gérer ça seul·e. Des gens formés t’écoutent, gratuitement.'}
        </Text>
      </View>
    </View>
  )

  const emergencies = (
    <View style={styles.emergency}>
      <Text variant="meta" tone="ink">
        En cas de danger immédiat (appels gratuits) :
      </Text>
      <View style={styles.chips}>
        {EMERGENCY_LINES.map((line) => (
          <Chip
            key={line.id}
            label={line.channel === 'sms' ? `SMS ${line.display}` : `${line.display} · ${line.name === 'Samu' ? 'Samu' : 'Urgences'}`}
            icon={line.channel === 'sms' ? MessageCircle : Phone}
            accessibilityHint={`${callLabel(line)}. ${line.description}`}
            onPress={() => void call(line)}
            testID={`support-call-${line.id}`}
          />
        ))}
      </View>
    </View>
  )

  if (compact) {
    return (
      <Card variant="flat" testID={testID}>
        {header}
        <View style={styles.chips}>
          {LISTENING_LINES.map((line) => (
            <Button
              key={line.id}
              label={line.id === '3114' ? `Appeler le ${line.display}` : line.name}
              icon={Phone}
              variant="secondary"
              size="sm"
              onPress={() => void call(line)}
              accessibilityHint={`${callLabel(line)}. ${[line.hours, line.cost].filter(Boolean).join(', ')}.`}
              testID={`support-call-${line.id}`}
            />
          ))}
        </View>
        {emergencies}
      </Card>
    )
  }

  return (
    <Card testID={testID}>
      {header}
      {LISTENING_LINES.map((line, index) => (
        <View key={line.id} style={styles.block}>
          {index > 0 ? <Divider /> : null}
          <LineRow line={line} onCall={(item) => void call(item)} />
        </View>
      ))}
      <Button
        label="Tu préfères écrire ? Tchat de Fil Santé Jeunes"
        icon={MessageCircle}
        variant="ghost"
        size="sm"
        onPress={() => void openExternal(FIL_SANTE_JEUNES_CHAT.url)}
        accessibilityHint="Ouvre le tchat anonyme de Fil Santé Jeunes dans le navigateur."
        testID="support-chat"
      />
      <Divider />
      {emergencies}
      <Text variant="micro" tone="muted">
        {supportVerifiedLabel()}
      </Text>
    </Card>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  block: { gap: space[3] },
  line: { gap: space[1] },
  callButton: { alignSelf: 'flex-start', marginTop: space[1] },
  emergency: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
})
