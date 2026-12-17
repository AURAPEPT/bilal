/**
 * Barre de saisie d'un commentaire, en bas de l'écran du post, juste au-dessus du clavier.
 * Surface verre (élément flottant), repli opaque (GlassSurface). Erreurs affichées au-dessus du
 * champ (`content_filtered` : message de `humanizeError`).
 * Propriétaire : MOBILE-FIL.
 */
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import { useRef, useState } from 'react'
import { Platform, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '@/lib/auth'
import { LIMITS } from '@/shared/config/policy'
import { MAX_FONT_SCALE, MIN_TOUCH, radii, space, typography, useTheme } from '@/theme'
import { GlassSurface, IconButton, Text } from '@/ui'
import { useAddComment } from './comments'
import { describeError } from './errors'
import { useKeyboardInset } from './useKeyboardInset'

/** Le compteur apparaît près de la limite. */
const COUNTER_FROM = LIMITS.commentBody - 100

export function CommentComposer({ postId }: { postId: string }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardInset()
  const { isSuspended } = useAuth()
  const send = useAddComment(postId)
  const inputRef = useRef<TextInputInstance>(null)
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = body.trim()
  const canSend = trimmed.length > 0 && body.length <= LIMITS.commentBody && !sending

  async function submit() {
    if (!canSend) {
      if (!trimmed) setError('Écris ton commentaire avant de l’envoyer.')
      return
    }
    setSending(true)
    setError(null)
    try {
      await send(trimmed)
      setBody('')
    } catch (e) {
      setError(describeError(e))
    } finally {
      setSending(false)
    }
  }

  const bottom = keyboard > 0 ? keyboard + space[2] : Math.max(insets.bottom, space[3])

  return (
    <View style={[styles.host, { paddingBottom: bottom }]} testID="comment-composer">
      <GlassSurface purpose="text" style={styles.surface}>
        {error ? (
          <Text variant="meta" tone="danger" accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {isSuspended ? (
          <Text variant="meta" style={styles.error}>
            Ton compte est suspendu : tu ne peux pas commenter pour l’instant.
          </Text>
        ) : (
          <View style={styles.row}>
            <TextInput
              ref={inputRef}
              value={body}
              onChangeText={(text) => {
                setBody(text)
                if (error) setError(null)
              }}
              placeholder="Ajoute un commentaire bienveillant…"
              placeholderTextColor={colors.muted}
              multiline
              maxLength={LIMITS.commentBody}
              editable={!sending}
              accessibilityLabel="Ton commentaire"
              accessibilityHint={`${LIMITS.commentBody} caractères maximum`}
              maxFontSizeMultiplier={MAX_FONT_SCALE.body}
              selectionColor={colors.accent}
              cursorColor={colors.accent}
              style={[styles.input, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.lineStrong }]}
              testID="comment-input"
            />
            <IconButton
              icon={ArrowUp}
              variant="accent"
              accessibilityLabel={sending ? 'Envoi du commentaire…' : 'Envoyer le commentaire'}
              disabled={!canSend}
              onPress={() => void submit()}
              testID="comment-send"
            />
          </View>
        )}
        {body.length >= COUNTER_FROM ? (
          <Text
            variant="micro"
            tone={body.length >= LIMITS.commentBody ? 'danger' : 'muted'}
            align="right"
            accessibilityLabel={`${body.length} caractères sur ${LIMITS.commentBody}`}
          >
            {body.length}/{LIMITS.commentBody}
          </Text>
        ) : null}
      </GlassSurface>
    </View>
  )
}

const styles = StyleSheet.create({
  host: { paddingHorizontal: space[3], paddingTop: space[2] },
  surface: { borderRadius: radii.card, padding: space[2], gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  input: {
    flex: 1,
    ...typography.body,
    minHeight: MIN_TOUCH,
    maxHeight: 132,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space[4],
    paddingTop: Platform.OS === 'ios' ? 12 : space[2],
    paddingBottom: Platform.OS === 'ios' ? 12 : space[2],
  },
  error: { paddingHorizontal: space[2], paddingTop: space[1] },
})
