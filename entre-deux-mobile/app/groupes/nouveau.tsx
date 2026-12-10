// Propriétaire : MOBILE-SOCIAL
/**
 * Créer un groupe (feuille modale) : nom, adresse (déduite du nom, modifiable), description,
 * visibilité, photo facultative. `create_community` (la personne devient propriétaire), puis
 * pose de la photo, puis ouverture de la page du groupe. Comme create-community-form du site.
 */
import { useRouter } from 'expo-router'
import X from 'lucide-react-native/icons/x'
import { useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { GroupAvatarField, type GroupAvatarFieldHandle } from '@/features/groupes/GroupAvatarField'
import { createCommunity, setCommunityAvatar, validateCommunityInput, type FieldErrors } from '@/features/groupes/api'
import { useInvalidateCommunities } from '@/features/groupes/hooks'
import { VisibilityChoice } from '@/features/groupes/ui'
import { HeaderActions } from '@/features/messages/ui/HeaderActions'
import { LIMITS } from '@/shared/config/policy'
import { COMMUNITY_SLUG_MAX, slugify, type CommunityVisibility } from '@/shared/communities/types'
import { humanizeError } from '@/shared/errors'
import { space } from '@/theme'
import { Button, Screen, Text, TextArea, TextField, useToast } from '@/ui'

export default function NewGroup() {
  const router = useRouter()
  const toast = useToast()
  const invalidate = useInvalidateCommunities()
  const avatarField = useRef<GroupAvatarFieldHandle>(null)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<CommunityVisibility>('public')
  const [avatarPath, setAvatarPath] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const effectiveSlug = slugEdited ? slug : slugify(name)

  const close = async () => {
    await avatarField.current?.discard()
    if (router.canGoBack()) router.back()
    else router.replace('/groupes')
  }

  const submit = async () => {
    if (pending || uploading) return
    const input = { name, slug: effectiveSlug, description, visibility }
    const local = validateCommunityInput(input)
    setErrors(local)
    setFormError(null)
    if (Object.keys(local).length > 0) return
    setPending(true)
    try {
      const result = await createCommunity(input)
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        setFormError(result.fieldErrors ? null : result.error)
        return
      }
      let avatarFailed = false
      if (avatarPath) {
        const saved = await setCommunityAvatar(result.data, avatarPath)
        if (saved.ok) avatarField.current?.commit()
        else avatarFailed = true
      }
      if (avatarFailed) await avatarField.current?.discard()
      invalidate()
      toast.show({
        message: avatarFailed ? 'Groupe créé, mais la photo n’a pas été enregistrée. Tu pourras la remettre dans les réglages.' : 'Groupe créé',
        tone: avatarFailed ? 'info' : 'success',
      })
      const created = effectiveSlug.trim().toLowerCase()
      if (router.canGoBack()) router.back()
      router.push({ pathname: '/groupes/[slug]', params: { slug: created } })
    } catch (error) {
      setFormError(humanizeError(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <HeaderActions placement="left" actions={[{ key: 'fermer', label: 'Fermer', sf: 'xmark', icon: X, onPress: () => void close(), disabled: pending }]} />
      <Screen largeTitle={false} contentStyle={styles.content} testID="new-group">
        <TextField
          label="Nom du groupe"
          required
          value={name}
          onChangeText={setName}
          error={errors.name}
          hint="Ex. Prépa entretiens Lyon, Alternance BTP, Saisonniers Alpes."
          maxLength={LIMITS.communityName}
          placeholder="Prépa entretiens Lyon"
          autoComplete="off"
          returnKeyType="next"
          disabled={pending}
        />
        <TextField
          label="Adresse du groupe"
          required
          value={effectiveSlug}
          onChangeText={(value) => {
            setSlugEdited(true)
            setSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, COMMUNITY_SLUG_MAX))
          }}
          error={errors.slug}
          hint={`Elle apparaît dans le lien : /groupes/${effectiveSlug || 'mon-groupe'}. Elle ne pourra plus changer.`}
          maxLength={COMMUNITY_SLUG_MAX}
          placeholder="prepa-entretiens-lyon"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          disabled={pending}
        />
        <TextArea
          label="Description"
          optional
          value={description}
          onChangeText={setDescription}
          error={errors.description}
          hint="À quoi sert le groupe, pour qui, les règles de base."
          maxLength={LIMITS.communityDescription}
          minLines={3}
          disabled={pending}
        />
        <VisibilityChoice value={visibility} onChange={setVisibility} disabled={pending} />
        <GroupAvatarField
          ref={avatarField}
          path={avatarPath}
          savedPath={null}
          onChange={setAvatarPath}
          name={name}
          seed={effectiveSlug}
          onBusyChange={setUploading}
        />
        {formError ? (
          <Text tone="danger" accessibilityLiveRegion="assertive">
            {formError}
          </Text>
        ) : null}
        <View style={styles.submit}>
          <Button label="Créer le groupe" size="lg" block loading={pending} loadingLabel="Création…" disabled={uploading} onPress={() => void submit()} />
          <Text variant="meta" align="center">
            Tu en seras propriétaire : tu pourras le modifier, gérer les membres ou le supprimer.
          </Text>
        </View>
      </Screen>
    </>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[5], paddingBottom: space[10] },
  submit: { gap: space[2], marginTop: space[2] },
})
