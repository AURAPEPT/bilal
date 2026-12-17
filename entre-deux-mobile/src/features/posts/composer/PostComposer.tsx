/**
 * Formulaire de création d'un post (onglet Poster) : catégorie, texte avec compteur, jusqu'à
 * 4 photos OU 1 vidéo, visibilité (hors groupe), publication. Comme PostComposer du site.
 *
 * Préremplissage (contrat ECRANS §2) : `initialCategory`, `initialBody`, `communityId`.
 * Propriétaire : MOBILE-FIL.
 */
import { Image } from 'expo-image'
import * as Haptics from 'expo-haptics'
import Film from 'lucide-react-native/icons/film'
import ImagePlus from 'lucide-react-native/icons/image-plus'
import Lock from 'lucide-react-native/icons/lock'
import Send from 'lucide-react-native/icons/send'
import X from 'lucide-react-native/icons/x'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { pickMedia, validateSelection, type PickedMedia } from '@/lib/media'
import { LIMITS } from '@/shared/config/policy'
import { CATEGORY_HINTS, CATEGORY_LABELS } from '@/shared/labels'
import type { PostCategory, PostVisibility } from '@/shared/posts/types'
import { CATEGORY_COLOR, brand, radii, space, useTheme } from '@/theme'
import { Button, Chip, IconButton, SegmentedControl, Text, TextArea } from '@/ui'
import { CATEGORY_ICONS, POST_CATEGORIES } from '../categories'
import { describeError } from '../errors'
import { checkDraft, errorField, publishPost } from './publish'

export type PostComposerProps = {
  initialCategory?: PostCategory
  initialBody?: string
  /** Publier dans un groupe (la base vérifie l'adhésion). */
  communityId?: string | null
  /** Nom du groupe, s'il est connu. */
  communityName?: string | null
  /** Après une publication réussie (le formulaire est déjà vidé). */
  onPublished: (postId: string) => void
  disabled?: boolean
}

const VISIBILITY_OPTIONS = [
  { value: 'public', label: 'Tout le monde', accessibilityLabel: 'Tout le monde (membres connectés)' },
  { value: 'friends', label: 'Mes amis', accessibilityLabel: 'Mes amis seulement' },
] as const

function formatDuration(ms: number | null): string | null {
  if (!ms || ms <= 0) return null
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export function PostComposer({ initialCategory, initialBody, communityId = null, communityName, onPublished, disabled = false }: PostComposerProps) {
  const { colors } = useTheme()
  const { user } = useAuth()
  const [category, setCategory] = useState<PostCategory>(initialCategory ?? 'discut')
  const [body, setBody] = useState((initialBody ?? '').slice(0, LIMITS.postBody))
  const [visibility, setVisibility] = useState<PostVisibility>('public')
  const [media, setMedia] = useState<PickedMedia[]>([])
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'posting'>('idle')
  const [bodyError, setBodyError] = useState<string | null>(null)
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const busy = phase !== 'idle'
  const hasVideo = media.some((item) => item.kind === 'video')
  const canAddMedia = !busy && !disabled && !hasVideo && media.length < LIMITS.postMedia
  const hasContent = body.trim().length > 0 || media.length > 0

  function reset() {
    setCategory('discut')
    setBody('')
    setVisibility('public')
    setMedia([])
    setBodyError(null)
    setMediaError(null)
    setFormError(null)
  }

  async function addMedia() {
    setMediaError(null)
    const result = await pickMedia({ allowVideo: media.length === 0, maxImages: LIMITS.postMedia - media.length })
    if (result.status === 'cancelled') return
    if (result.status === 'error') {
      setMediaError(result.message)
      return
    }
    const next = [...media, ...result.items]
    const problem = validateSelection(next, 'post-media')
    if (problem) {
      setMediaError(problem)
      return
    }
    setMedia(next)
  }

  async function submit() {
    if (!user || busy || disabled) return
    const check = checkDraft(body, media)
    if (!check.ok) {
      if (check.field === 'body') setBodyError(check.message)
      else setMediaError(check.message)
      return
    }
    setBodyError(null)
    setMediaError(null)
    setFormError(null)
    try {
      const { id } = await publishPost({ userId: user.id, body, category, visibility, communityId, media, onPhase: setPhase })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      reset()
      onPublished(id)
    } catch (error) {
      const message = describeError(error)
      const field = errorField(error)
      if (field === 'body') setBodyError(message)
      else if (field === 'media') setMediaError(message)
      else setFormError(message)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
    } finally {
      setPhase('idle')
    }
  }

  return (
    <View style={styles.form} testID="post-composer">
      <View style={styles.block}>
        <Text variant="bodyStrong" accessibilityElementsHidden importantForAccessibility="no">
          Catégorie
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Catégorie">
          {POST_CATEGORIES.map((value) => (
            <Chip
              key={value}
              label={CATEGORY_LABELS[value]}
              role="radio"
              tone={CATEGORY_COLOR[value]}
              icon={CATEGORY_ICONS[value]}
              selected={category === value}
              accessibilityHint={CATEGORY_HINTS[value]}
              onPress={() => setCategory(value)}
              testID={`compose-category-${value}`}
            />
          ))}
        </View>
        <Text variant="meta">{CATEGORY_HINTS[category]}</Text>
      </View>

      <TextArea
        label="Ton post"
        value={body}
        onChangeText={(text) => {
          setBody(text)
          if (bodyError) setBodyError(null)
        }}
        maxLength={LIMITS.postBody}
        placeholder="Une astuce, une question, un coup de mou…"
        minLines={5}
        error={bodyError}
        disabled={busy || disabled}
        testID="compose-body"
      />

      <View style={styles.block}>
        {media.length > 0 ? (
          <View style={styles.thumbs} accessibilityLabel="Médias à publier">
            {media.map((item, index) => {
              const label = item.kind === 'video' ? 'la vidéo' : `la photo ${index + 1}`
              const duration = formatDuration(item.duration)
              return (
                <View key={`${item.uri}-${index}`} style={[styles.thumb, { backgroundColor: colors.surface2, borderColor: colors.line }]}>
                  {item.kind === 'image' ? (
                    <Image source={{ uri: item.uri }} style={styles.fill} contentFit="cover" accessible accessibilityLabel={`Photo ${index + 1}`} />
                  ) : (
                    <View style={[styles.fill, styles.videoThumb, { backgroundColor: brand.night }]} accessible accessibilityLabel={duration ? `Vidéo, ${duration}` : 'Vidéo'}>
                      <Film color={brand.cream} size={28} aria-hidden />
                      {duration ? (
                        <Text variant="micro" style={{ color: brand.cream }}>
                          {duration}
                        </Text>
                      ) : null}
                    </View>
                  )}
                  {!busy ? (
                    <IconButton
                      icon={X}
                      variant="filled"
                      accessibilityLabel={`Retirer ${label}`}
                      onPress={() => {
                        setMedia((current) => current.filter((_, i) => i !== index))
                        setMediaError(null)
                      }}
                      style={styles.remove}
                    />
                  ) : null}
                </View>
              )
            })}
          </View>
        ) : null}
        <Button
          label={hasVideo ? 'Vidéo ajoutée' : media.length > 0 ? 'Ajouter une photo' : 'Photo ou vidéo'}
          icon={hasVideo ? Film : ImagePlus}
          variant="secondary"
          size="sm"
          disabled={!canAddMedia}
          onPress={() => void addMedia()}
          accessibilityHint="Jusqu’à 4 photos, ou une seule vidéo de 50 Mo maximum. La position des photos est retirée."
          testID="compose-add-media"
        />
        {mediaError ? (
          <Text variant="meta" tone="danger" accessibilityRole="alert" testID="compose-media-error">
            {mediaError}
          </Text>
        ) : null}
      </View>

      {communityId ? (
        <View style={styles.inline}>
          <Lock color={colors.muted} size={16} aria-hidden />
          <Text variant="meta" style={styles.flex}>
            Publié dans {communityName ? `le groupe ${communityName}` : 'ce groupe'} : visible par celles et ceux qui peuvent voir le groupe.
          </Text>
        </View>
      ) : (
        <View style={styles.block}>
          <Text variant="bodyStrong" accessibilityElementsHidden importantForAccessibility="no">
            Qui peut voir ton post ?
          </Text>
          <SegmentedControl
            options={VISIBILITY_OPTIONS}
            value={visibility}
            onChange={setVisibility}
            accessibilityLabel="Qui peut voir ton post ?"
            testID="compose-visibility"
          />
        </View>
      )}

      {formError ? (
        <View style={[styles.error, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert">
          <Text variant="bodyStrong" tone="danger">
            {formError}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button
          label="Publier"
          loadingLabel={phase === 'uploading' ? 'Envoi des médias…' : 'Publication…'}
          icon={Send}
          size="lg"
          block
          loading={busy}
          disabled={disabled || !hasContent}
          onPress={() => void submit()}
          testID="compose-submit"
        />
        {hasContent && !busy ? <Button label="Effacer" variant="ghost" block onPress={reset} /> : null}
      </View>
    </View>
  )
}

const THUMB = 96

const styles = StyleSheet.create({
  form: { gap: space[5] },
  block: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  thumb: { width: THUMB, height: THUMB, borderRadius: radii.sticker, borderWidth: 1, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  videoThumb: { alignItems: 'center', justifyContent: 'center', gap: space[1] },
  remove: { position: 'absolute', top: -2, right: -2 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  flex: { flex: 1 },
  error: { borderRadius: radii.field, paddingHorizontal: space[3] + 2, paddingVertical: space[2] + 2 },
  actions: { gap: space[2] },
})
