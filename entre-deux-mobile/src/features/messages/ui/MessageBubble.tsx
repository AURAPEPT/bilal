// Propriétaire : MOBILE-SOCIAL
/**
 * Bulle d'un message (comme message-bubble.tsx du site) : texte brut, photo (URL signée ou
 * aperçu local pendant l'envoi), heure en fin de série, état d'envoi (« Envoi… », échec avec
 * Réessayer / Annuler). Appui long (ou action VoiceOver) : menu du message.
 */
import { Image } from 'expo-image'
import ImageOff from 'lucide-react-native/icons/image-off'
import { memo, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import { personName, type ChatPerson } from '@/shared/messages/types'
import { MIN_TOUCH, space, useTheme } from '@/theme'
import { Avatar, Button, Text } from '@/ui'
import { formatMessageTime } from '../format'
import type { BubblePosition, ChatItem } from '../thread'

const PHOTO_SIZE = 220
const AVATAR_SIZE = 28

export type MessageBubbleProps = {
  item: ChatItem
  mine: boolean
  isGroup: boolean
  sender: ChatPerson | null
  position: BubblePosition
  onMenu: (item: ChatItem) => void
  onOpenImage: (url: string) => void
  onRetry: (key: string) => void
  onDiscard: (key: string) => void
}

function Photo({ uri, pending, onOpen }: { uri: string | null; pending: boolean; onOpen?: () => void }) {
  const { colors } = useTheme()
  const [failed, setFailed] = useState(false)
  if (!uri || failed) {
    return (
      <View style={[styles.photo, styles.photoMissing, { backgroundColor: colors.surface3 }]} accessible accessibilityLabel="Photo indisponible">
        <ImageOff color={colors.muted} size={28} aria-hidden />
        <Text variant="meta">Photo indisponible</Text>
      </View>
    )
  }
  const image = (
    <Image source={{ uri }} style={[styles.photo, pending && styles.pendingPhoto]} contentFit="cover" transition={150} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
  )
  if (!onOpen) return image
  return (
    <Pressable onPress={onOpen} accessibilityRole="imagebutton" accessibilityLabel="Photo envoyée dans la conversation" accessibilityHint="Ouvre la photo en grand.">
      {image}
    </Pressable>
  )
}

export const MessageBubble = memo(function MessageBubble({ item, mine, isGroup, sender, position, onMenu, onOpenImage, onRetry, onDiscard }: MessageBubbleProps) {
  const { colors } = useTheme()
  const deleted = item.type === 'message' && item.deleted
  const body = item.type === 'message' ? item.message.body : item.body
  const createdAt = item.type === 'message' ? item.message.created_at : item.created_at
  const photoUri = item.type === 'message' ? (item.message.media?.url ?? null) : (item.file?.uri ?? null)
  const hasPhoto = item.type === 'message' ? item.message.media !== null : item.file !== null
  const pending = item.type === 'pending'
  const failed = pending && item.status === 'failed'
  const showName = isGroup && !mine && position.first
  const showAvatar = isGroup && !mine
  const name = mine ? 'Toi' : personName(sender)
  const time = formatMessageTime(createdAt)

  const bubbleColors = deleted
    ? { backgroundColor: 'transparent', borderColor: colors.line, borderWidth: 1 }
    : mine
      ? { backgroundColor: colors.accent }
      : { backgroundColor: colors.surface2 }
  const textTone = mine && !deleted ? 'onAccent' : 'ink'

  const status = pending ? (failed ? 'Échec de l’envoi' : 'Envoi…') : null
  const label = [
    `${name}, ${time}`,
    deleted ? 'Message supprimé' : null,
    !deleted && hasPhoto ? 'Photo' : null,
    !deleted && body ? body : null,
    status,
  ]
    .filter(Boolean)
    .join('. ')

  const radius = 20
  const corner = 6
  const shape = mine
    ? { borderTopRightRadius: position.first ? radius : corner, borderBottomRightRadius: position.last ? radius : corner }
    : { borderTopLeftRadius: position.first ? radius : corner, borderBottomLeftRadius: position.last ? radius : corner }

  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowOther, { marginTop: position.first ? space[2] : 2 }]}>
      {showAvatar ? (
        <View style={styles.avatarSlot}>
          {position.last ? <Avatar uri={sender?.avatar_url} name={personName(sender)} seed={sender?.username} size={AVATAR_SIZE} /> : null}
        </View>
      ) : null}
      <View style={[styles.column, mine ? styles.columnMine : styles.columnOther]}>
        {showName ? (
          <Text variant="micro" tone="muted" style={styles.name} numberOfLines={1}>
            {personName(sender)}
          </Text>
        ) : null}
        <Pressable
          onLongPress={deleted || pending ? undefined : () => onMenu(item)}
          delayLongPress={350}
          accessible
          accessibilityRole="text"
          accessibilityLabel={label}
          accessibilityHint={deleted || pending ? undefined : 'Actions disponibles : copier, signaler ou supprimer.'}
          accessibilityActions={deleted || pending ? undefined : [{ name: 'activate', label: 'Actions du message' }, { name: 'longpress', label: 'Actions du message' }]}
          onAccessibilityAction={() => onMenu(item)}
          testID={`message-${item.key}`}
          style={({ pressed }) => [styles.bubble, bubbleColors, { borderRadius: radius }, shape, pressed && !deleted && styles.pressed]}
        >
          {deleted ? (
            <Text variant="meta" style={styles.deleted}>
              Message supprimé
            </Text>
          ) : (
            <>
              {hasPhoto ? (
                <View style={styles.photoWrap}>
                  <Photo uri={photoUri} pending={pending} onOpen={!pending && photoUri ? () => onOpenImage(photoUri) : undefined} />
                  {pending && !failed ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#fff" accessibilityElementsHidden /> : null}
                </View>
              ) : null}
              {body ? (
                <Text tone={textTone} style={[styles.body, hasPhoto && styles.bodyAfterPhoto]}>
                  {body}
                </Text>
              ) : null}
            </>
          )}
        </Pressable>
        {position.last || pending ? (
          <Text variant="micro" tone={failed ? 'danger' : 'muted'} style={styles.meta} accessibilityElementsHidden importantForAccessibility="no">
            {status ?? time}
          </Text>
        ) : null}
        {failed ? (
          <View style={styles.failed}>
            {item.error ? (
              <Text variant="meta" tone="danger" style={styles.failedText} accessibilityRole="alert">
                {item.error}
              </Text>
            ) : null}
            <View style={styles.failedActions}>
              <Button label="Réessayer" size="sm" variant="secondary" onPress={() => onRetry(item.key)} />
              <Button label="Annuler" size="sm" variant="ghost" onPress={() => onDiscard(item.key)} />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: space[3], gap: space[2] },
  rowMine: { justifyContent: 'flex-end' },
  rowOther: { justifyContent: 'flex-start' },
  avatarSlot: { width: AVATAR_SIZE, minHeight: AVATAR_SIZE, marginBottom: 18 },
  column: { maxWidth: '80%', gap: 2 },
  columnMine: { alignItems: 'flex-end' },
  columnOther: { alignItems: 'flex-start' },
  name: { marginLeft: space[3] },
  bubble: { paddingHorizontal: space[3], paddingVertical: space[2], minHeight: MIN_TOUCH - 8, justifyContent: 'center', overflow: 'hidden' },
  pressed: { opacity: 0.8 },
  body: { flexShrink: 1 },
  bodyAfterPhoto: { marginTop: space[2] },
  deleted: { fontStyle: 'italic' },
  photoWrap: { marginHorizontal: -space[3] + 4, marginTop: -space[2] + 4, borderRadius: 16, overflow: 'hidden' },
  photo: { width: PHOTO_SIZE, height: PHOTO_SIZE, borderRadius: 16 },
  pendingPhoto: { opacity: 0.6 },
  photoMissing: { alignItems: 'center', justifyContent: 'center', gap: space[2] },
  meta: { marginHorizontal: space[2] },
  failed: { alignItems: 'flex-end', gap: space[1] },
  failedText: { textAlign: 'right' },
  failedActions: { flexDirection: 'row', gap: space[2] },
})
