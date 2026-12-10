// Propriétaire : MOBILE-SOCIAL
/**
 * À propos d'un groupe (paramètre `slug`) : description, visibilité, membres, date de création.
 * Owner/admin : réglages (nom, description, visibilité, photo). Propriétaire : suppression.
 * Comme /groupes/[slug]/a-propos et community-settings du site.
 */
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import Trash2 from 'lucide-react-native/icons/trash-2'
import UsersRound from 'lucide-react-native/icons/users-round'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { GroupAvatarField, type GroupAvatarFieldHandle } from '@/features/groupes/GroupAvatarField'
import { deleteCommunity, setCommunityAvatar, updateCommunity, type Community } from '@/features/groupes/api'
import { useCommunity, useInvalidateCommunities } from '@/features/groupes/hooks'
import { VisibilityChoice } from '@/features/groupes/ui'
import { formatLongDate } from '@/features/messages/format'
import { useAuth } from '@/lib/auth'
import { isOwnMediaPath, removeUploadedMedia } from '@/lib/media'
import { LIMITS } from '@/shared/config/policy'
import { VISIBILITY_HINTS, VISIBILITY_LABELS, canManageCommunity, membersLabel, type CommunityVisibility } from '@/shared/communities/types'
import { humanizeError } from '@/shared/errors'
import { space } from '@/theme'
import { Button, Card, Divider, EmptyState, Screen, Skeleton, Text, TextArea, TextField, confirm, useToast } from '@/ui'

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.info} accessible accessibilityLabel={`${label} : ${value}`}>
      <Text variant="bodyStrong">{label}</Text>
      <Text variant="meta">{value}</Text>
    </View>
  )
}

function Settings({ community }: { community: Community }) {
  const router = useRouter()
  const toast = useToast()
  const { user } = useAuth()
  const invalidate = useInvalidateCommunities()
  const avatarField = useRef<GroupAvatarFieldHandle>(null)
  const [name, setName] = useState(community.name)
  const [description, setDescription] = useState(community.description)
  const [visibility, setVisibility] = useState<CommunityVisibility>(community.visibility)
  const [avatarPath, setAvatarPath] = useState<string | null>(community.avatar_path)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isOwner = community.my_role === 'owner'

  // Formulaire abandonné : la photo envoyée mais pas enregistrée est supprimée.
  useEffect(() => {
    const field = avatarField.current
    return () => void field?.discard()
  }, [])

  const dirty =
    name !== community.name || description !== community.description || visibility !== community.visibility || avatarPath !== community.avatar_path

  const save = async () => {
    if (saving || uploading) return
    setSaving(true)
    setError(null)
    try {
      const fieldsChanged = name !== community.name || description !== community.description || visibility !== community.visibility
      if (fieldsChanged) {
        const result = await updateCommunity({ communityId: community.id, name, description, visibility })
        if (!result.ok) {
          setError(result.error)
          return
        }
      }
      if (avatarPath !== community.avatar_path) {
        const previous = community.avatar_path
        const result = await setCommunityAvatar(community.id, avatarPath)
        if (!result.ok) {
          setError(`La photo n’a pas été enregistrée. ${result.error}`)
          return
        }
        avatarField.current?.commit()
        // L'ancienne photo, si c'est moi qui l'avais envoyée (sinon, la purge quotidienne s'en charge).
        if (previous && user && isOwnMediaPath(previous, user.id)) void removeUploadedMedia('avatars', [previous])
      }
      invalidate({ feed: visibility !== community.visibility })
      toast.show({ message: 'Modifications enregistrées', tone: 'success' })
    } catch (saveError) {
      setError(humanizeError(saveError))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    const ok = await confirm({
      title: `Supprimer « ${community.name} » ?`,
      message: 'Le groupe, ses posts et leurs commentaires seront effacés pour tout le monde. Impossible de revenir en arrière.',
      confirmLabel: 'Supprimer le groupe',
      destructive: true,
    })
    if (!ok) return
    setDeleting(true)
    const result = await deleteCommunity(community.id)
    setDeleting(false)
    if (!result.ok) return toast.show({ message: `Le groupe n’a pas été supprimé. ${result.error}`, tone: 'danger' })
    invalidate({ feed: true })
    toast.show({ message: 'Groupe supprimé', tone: 'success' })
    router.dismissTo('/groupes')
  }

  return (
    <View style={styles.section}>
      <Text variant="heading">Réglages du groupe</Text>
      <TextField label="Nom du groupe" required value={name} onChangeText={setName} maxLength={LIMITS.communityName} disabled={saving} />
      <TextArea label="Description" optional value={description} onChangeText={setDescription} maxLength={LIMITS.communityDescription} minLines={3} disabled={saving} />
      <VisibilityChoice value={visibility} onChange={setVisibility} disabled={saving} />
      {visibility !== community.visibility ? (
        <Text variant="meta" tone="warning">
          {visibility === 'private'
            ? 'En passant en privé, seuls les membres verront les posts. Les nouvelles personnes devront demander à rejoindre.'
            : 'En passant en public, tout le monde pourra voir les posts et rejoindre le groupe sans demande.'}
        </Text>
      ) : null}
      <GroupAvatarField
        ref={avatarField}
        path={avatarPath}
        savedPath={community.avatar_path}
        onChange={setAvatarPath}
        name={name || community.name}
        seed={community.slug}
        onBusyChange={setUploading}
      />
      {error ? (
        <Text tone="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
      <Button label="Enregistrer" block loading={saving} loadingLabel="Enregistrement…" disabled={!dirty || uploading} onPress={() => void save()} />

      {isOwner ? (
        <View style={styles.danger}>
          <Divider />
          <Text variant="bodyStrong">Supprimer le groupe</Text>
          <Text variant="meta">Le groupe, ses posts et leurs commentaires seront effacés pour tout le monde.</Text>
          <Button label="Supprimer le groupe" variant="danger" icon={Trash2} loading={deleting} onPress={() => void remove()} />
        </View>
      ) : null}
    </View>
  )
}

export default function GroupAbout() {
  const params = useLocalSearchParams<{ slug: string }>()
  const slug = first(params.slug)
  const query = useCommunity(slug)
  const community = query.data ?? null

  return (
    <>
      <Stack.Screen options={{ title: community && canManageCommunity(community) ? 'Réglages du groupe' : 'À propos du groupe' }} />
      <Screen largeTitle={false} contentStyle={styles.content} testID="group-about">
        {query.isPending ? (
          <View style={styles.section} accessible accessibilityLabel="Chargement du groupe">
            <Skeleton width="60%" height={24} />
            <Skeleton width="90%" height={16} />
            <Skeleton width="80%" height={16} />
          </View>
        ) : query.isError || !community ? (
          <EmptyState
            icon={UsersRound}
            title={query.isError ? 'Le groupe n’a pas pu s’afficher' : 'Ce groupe n’existe pas (ou plus)'}
            message={query.isError ? humanizeError(query.error) : 'Il a peut-être été supprimé, ou le lien est incomplet.'}
            action={query.isError ? { label: 'Réessayer', onPress: () => void query.refetch() } : undefined}
          />
        ) : (
          <>
            <View style={styles.section}>
              <Text variant="title">{community.name}</Text>
              {community.description ? <Text selectable>{community.description}</Text> : <Text variant="meta">Pas encore de description.</Text>}
              <Card style={styles.card}>
                <InfoRow label="Visibilité" value={`${VISIBILITY_LABELS[community.visibility]} · ${VISIBILITY_HINTS[community.visibility]}`} />
                <Divider />
                <InfoRow label="Membres" value={membersLabel(community.member_count)} />
                <Divider />
                <InfoRow label="Créé le" value={formatLongDate(community.created_at)} />
              </Card>
            </View>
            {canManageCommunity(community) ? <Settings key={`${community.id}:${community.avatar_path ?? ''}`} community={community} /> : null}
          </>
        )}
      </Screen>
    </>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[8], paddingBottom: space[10] },
  section: { gap: space[4] },
  card: { gap: space[3] },
  info: { gap: 2 },
  danger: { gap: space[2], marginTop: space[4] },
})
