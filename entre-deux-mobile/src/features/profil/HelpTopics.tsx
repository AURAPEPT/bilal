/**
 * « Coups de pouce » sur un profil (migration 9) : « Je peux aider pour : CV, Entretien ».
 * Rien si le membre n'a rien choisi ; sur son propre profil vide, une invitation douce à le
 * remplir (vers Paramètres › Mon profil). Comme HelpTopicsSection du site
 * (src/components/profile/help-topics.tsx).
 * Propriétaire : COMMU (v1.1).
 */
import { useRouter } from 'expo-router'
import HandHeart from 'lucide-react-native/icons/hand-heart'
import { StyleSheet, View } from 'react-native'
import { HELP_TOPIC_LABELS, formatHelpTopics, sortHelpTopics } from '@/shared/profiles/types'
import { radii, space, useTheme } from '@/theme'
import { Badge, Button, Text } from '@/ui'

export function HelpTopics({ topics, isMe }: { topics: readonly string[]; isMe: boolean }) {
  const router = useRouter()
  const { colors } = useTheme()
  const list = sortHelpTopics(topics)

  if (list.length === 0) {
    if (!isMe) return null
    return (
      <View style={[styles.invite, { backgroundColor: colors.surface2 }]} testID="help-topics-invite">
        <View style={styles.inviteText}>
          <HandHeart color={colors.accentText} size={22} aria-hidden />
          <Text style={styles.shrink}>
            Toi aussi, tu peux filer un coup de pouce. Dis en quoi tu peux aider (CV, entretien…) : d’autres membres pourront te
            trouver.
          </Text>
        </View>
        <Button label="Choisir mes sujets" variant="secondary" size="sm" style={styles.start} onPress={() => router.push('/parametres/profil')} />
      </View>
    )
  }

  return (
    <View style={styles.root} testID="help-topics" accessible accessibilityLabel={`Je peux aider pour : ${formatHelpTopics(list)}`}>
      <View style={styles.title}>
        <HandHeart color={colors.accentText} size={16} aria-hidden />
        <Text variant="bodyStrong">Je peux aider pour :</Text>
      </View>
      <View style={styles.badges}>
        {list.map((topic) => (
          <Badge key={topic} label={HELP_TOPIC_LABELS[topic]} tone="accent" />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: space[2] },
  title: { flexDirection: 'row', alignItems: 'center', gap: space[1] + 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  invite: { gap: space[3], padding: space[4], borderRadius: radii.card },
  inviteText: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  shrink: { flex: 1 },
  start: { alignSelf: 'flex-start' },
})
