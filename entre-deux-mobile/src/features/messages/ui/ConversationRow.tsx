// Propriétaire : MOBILE-SOCIAL
/** Ligne de la liste des conversations : avatar, titre, aperçu du dernier message, heure, non lu. */
import ImageIcon from 'lucide-react-native/icons/image'
import { memo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import type { ConversationSummary } from '@/shared/messages/types'
import { MIN_TOUCH, brand, space, useTheme } from '@/theme'
import { Text } from '@/ui'
import { formatListTime } from '../format'
import { previewText } from '../inbox'
import { PeopleAvatar } from './PeopleAvatar'

export type ConversationRowProps = {
  conversation: ConversationSummary
  viewerId: string
  now: number
  onPress: (conversation: ConversationSummary) => void
}

export const ConversationRow = memo(function ConversationRow({ conversation, viewerId, now, onPress }: ConversationRowProps) {
  const { colors } = useTheme()
  const preview = previewText(conversation, viewerId)
  const time = formatListTime(conversation.last_message_at ?? conversation.created_at, now)
  const people = conversation.others.map((m) => m.profile)
  const label = [
    conversation.is_group ? `Groupe ${conversation.title}` : conversation.title,
    conversation.unread ? 'non lu' : null,
    preview,
    time,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <Pressable
      onPress={() => onPress(conversation)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Ouvre la conversation."
      testID={`conversation-${conversation.id}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface2 }]}
    >
      <PeopleAvatar people={people.length > 0 ? people : [null]} fallback={conversation.title} />
      <View style={styles.texts}>
        <View style={styles.titleRow}>
          <Text variant={conversation.unread ? 'bodyStrong' : 'body'} numberOfLines={1} style={styles.title}>
            {conversation.title}
          </Text>
          <Text variant="meta" tone={conversation.unread ? 'accent' : 'muted'}>
            {time}
          </Text>
        </View>
        <View style={styles.previewRow}>
          {conversation.last_message?.has_media ? <ImageIcon color={colors.muted} size={16} aria-hidden /> : null}
          <Text variant="meta" tone={conversation.unread ? 'ink' : 'muted'} numberOfLines={2} style={styles.preview}>
            {preview}
          </Text>
          {conversation.unread ? <View style={[styles.dot, { backgroundColor: brand.coral }]} /> : null}
        </View>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: MIN_TOUCH + 28 },
  texts: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space[2] },
  title: { flex: 1 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  preview: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
})
