// Propriétaire : MOBILE-SOCIAL
/**
 * Barre de saisie flottante d'une conversation (verre Liquid Glass, repli opaque) : photo
 * (une seule, comme le site), texte multiligne (LIMITS.messageBody), bouton « Envoyer ».
 * Placée par l'écran juste au-dessus du clavier.
 */
import ArrowUp from 'lucide-react-native/icons/arrow-up'
import ImagePlus from 'lucide-react-native/icons/image-plus'
import X from 'lucide-react-native/icons/x'
import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, StyleSheet, TextInput, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native'
import { pickMedia, type PickedMedia } from '@/lib/media'
import { LIMITS } from '@/shared/config/policy'
import { MAX_FONT_SCALE, MIN_TOUCH, radii, space, typography, useTheme } from '@/theme'
import { GlassSurface, Text, useToast } from '@/ui'

export type ComposerDraft = { body: string; file: PickedMedia | null }

export type ComposerProps = {
  onSend: (draft: ComposerDraft) => void
  placeholder: string
  onLayout?: (event: LayoutChangeEvent) => void
  style?: StyleProp<ViewStyle>
}

export function Composer({ onSend, placeholder, onLayout, style }: ComposerProps) {
  const { colors } = useTheme()
  const toast = useToast()
  const [body, setBody] = useState('')
  const [file, setFile] = useState<PickedMedia | null>(null)
  const trimmed = body.trim()
  const canSend = trimmed.length > 0 || file !== null
  const nearLimit = body.length > LIMITS.messageBody - 200

  async function choosePhoto() {
    const result = await pickMedia({ maxImages: 1 })
    if (result.status === 'picked') setFile(result.items[0] ?? null)
    else if (result.status === 'error') toast.show({ message: result.message, tone: 'danger' })
  }

  function send() {
    if (!canSend) return
    onSend({ body: trimmed, file })
    setBody('')
    setFile(null)
  }

  return (
    <View style={style} onLayout={onLayout} pointerEvents="box-none">
      <GlassSurface style={styles.surface}>
        {file ? (
          <View style={styles.preview}>
            <Image source={{ uri: file.uri }} style={styles.thumb} contentFit="cover" accessibilityLabel="Photo à envoyer" accessible />
            <Pressable
              onPress={() => setFile(null)}
              accessibilityRole="button"
              accessibilityLabel="Retirer la photo"
              hitSlop={8}
              style={[styles.remove, { backgroundColor: colors.ink }]}
            >
              <X color={colors.bg} size={14} strokeWidth={3} aria-hidden />
            </Pressable>
          </View>
        ) : null}
        <View style={styles.row}>
          <Pressable
            onPress={() => void choosePhoto()}
            accessibilityRole="button"
            accessibilityLabel={file ? 'Changer la photo' : 'Ajouter une photo'}
            style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.surface2 }]}
            testID="composer-photo"
          >
            <ImagePlus color={colors.ink} size={22} aria-hidden />
          </Pressable>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={LIMITS.messageBody}
            accessibilityLabel="Message"
            accessibilityHint={nearLimit ? `${body.length} sur ${LIMITS.messageBody} caractères` : undefined}
            maxFontSizeMultiplier={MAX_FONT_SCALE.body}
            style={[styles.input, { color: colors.ink, backgroundColor: colors.surface, borderColor: colors.line }]}
            testID="composer-input"
          />
          <Pressable
            onPress={send}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Envoyer"
            accessibilityState={{ disabled: !canSend }}
            style={({ pressed }) => [
              styles.send,
              { backgroundColor: canSend ? (pressed ? colors.accentHover : colors.accent) : colors.surface3 },
            ]}
            testID="composer-send"
          >
            <ArrowUp color={canSend ? colors.accentInk : colors.muted} size={22} strokeWidth={2.5} aria-hidden />
          </Pressable>
        </View>
        {nearLimit ? (
          <Text variant="micro" tone={body.length >= LIMITS.messageBody ? 'danger' : 'muted'} align="right" style={styles.count}>
            {body.length}/{LIMITS.messageBody}
          </Text>
        ) : null}
      </GlassSurface>
    </View>
  )
}

const styles = StyleSheet.create({
  surface: { borderRadius: 26, padding: space[1] + 2, gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space[1] },
  iconButton: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: MIN_TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    ...typography.body,
    minHeight: MIN_TOUCH,
    maxHeight: 140,
    paddingHorizontal: space[3],
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
  },
  send: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', paddingHorizontal: space[2], paddingTop: space[1] },
  thumb: { width: 72, height: 72, borderRadius: 14 },
  remove: { position: 'absolute', top: 0, left: 72 - 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  count: { paddingHorizontal: space[3] },
})
