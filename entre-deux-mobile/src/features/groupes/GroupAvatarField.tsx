// Propriétaire : MOBILE-SOCIAL
/**
 * Photo du groupe (facultative), sur le modèle de src/features/compte/AvatarPicker.tsx :
 * recadrage carré, envoi dans `avatars/{uid}/…` (le trigger communities_avatar_guard exige un
 * fichier envoyé par la personne qui le pose). Une photo envoyée puis remplacée ou retirée avant
 * l'enregistrement est supprimée aussitôt ; la photo déjà enregistrée n'est jamais supprimée ici.
 */
import Camera from 'lucide-react-native/icons/camera'
import Trash2 from 'lucide-react-native/icons/trash-2'
import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { MediaError, pickMedia, removeUploadedMedia, uploadMedia } from '@/lib/media'
import { brand, space } from '@/theme'
import { Avatar, Button, Text } from '@/ui'

export type GroupAvatarFieldProps = {
  path: string | null
  /** Chemin enregistré en base (jamais supprimé ici). */
  savedPath: string | null
  onChange: (path: string | null) => void
  name: string
  seed?: string
  onBusyChange?: (busy: boolean) => void
}

export type GroupAvatarFieldHandle = {
  /** À appeler si le formulaire est abandonné : supprime la photo envoyée mais pas enregistrée. */
  discard: () => Promise<void>
  /** À appeler après l'enregistrement : la photo envoyée est désormais gardée. */
  commit: () => void
}

export const GroupAvatarField = forwardRef<GroupAvatarFieldHandle, GroupAvatarFieldProps>(function GroupAvatarField(
  { path, savedPath, onChange, name, seed, onBusyChange },
  ref,
) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const uploadedNotSaved = useRef<string | null>(null)

  async function discardPending() {
    const pending = uploadedNotSaved.current
    uploadedNotSaved.current = null
    if (pending && pending !== savedPath) await removeUploadedMedia('avatars', [pending])
  }

  useImperativeHandle(ref, () => ({
    discard: discardPending,
    commit: () => {
      uploadedNotSaved.current = null
    },
  }))

  function setBusyState(next: boolean) {
    setBusy(next)
    onBusyChange?.(next)
  }

  async function choose() {
    setError(null)
    const picked = await pickMedia({ square: true })
    if (picked.status === 'cancelled') return
    if (picked.status === 'error') return setError(picked.message)
    setBusyState(true)
    setPreview(picked.items[0].uri)
    try {
      const [uploaded] = await uploadMedia('avatars', picked.items)
      await discardPending()
      uploadedNotSaved.current = uploaded.path
      onChange(uploaded.path)
    } catch (uploadError) {
      setError(uploadError instanceof MediaError ? uploadError.message : 'L’envoi de la photo a échoué. Réessaie.')
    } finally {
      setPreview(null)
      setBusyState(false)
    }
  }

  async function remove() {
    await discardPending()
    onChange(null)
  }

  return (
    <View style={styles.row}>
      <View>
        <Avatar path={path} uri={preview} name={name || '?'} seed={seed} size={80} />
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={brand.cream} accessibilityLabel="Envoi de la photo…" />
          </View>
        ) : null}
      </View>
      <View style={styles.side}>
        <Text variant="bodyStrong">
          Photo du groupe <Text variant="meta">(facultative)</Text>
        </Text>
        <View style={styles.actions}>
          <Button label={path ? 'Changer la photo' : 'Choisir une photo'} variant="secondary" size="sm" icon={Camera} disabled={busy} onPress={choose} />
          {path ? <Button label="Retirer" variant="ghost" size="sm" icon={Trash2} disabled={busy} onPress={remove} /> : null}
        </View>
        {error ? (
          <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  side: { flex: 1, gap: space[2] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  busy: { ...StyleSheet.absoluteFill, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(14, 13, 34, 0.55)' },
})
