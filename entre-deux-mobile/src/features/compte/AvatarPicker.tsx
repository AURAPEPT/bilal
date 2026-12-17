/**
 * Photo de profil facultative (repris de src/components/profile/avatar-field.tsx du site) :
 * choix d'une photo (recadrage carré), réencodage, envoi dans `avatars/{uid}/…`, vérification
 * par le serveur. Une photo envoyée puis remplacée avant l'enregistrement est supprimée aussitôt
 * (jamais la photo déjà enregistrée).
 */
import Camera from 'lucide-react-native/icons/camera'
import Trash2 from 'lucide-react-native/icons/trash-2'
import { useRef, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { MediaError, pickMedia, removeUploadedMedia, uploadMedia } from '@/lib/media'
import { brand, space } from '@/theme'
import { Avatar, Button, Text } from '@/ui'

export type AvatarPickerProps = {
  /** `avatar_path` actuel (null : pas de photo). */
  path: string | null
  /** Chemin enregistré en base (jamais supprimé ici). */
  savedPath: string | null
  onChange: (path: string | null) => void
  name: string
  seed?: string
  onBusyChange?: (busy: boolean) => void
  error?: string | null
}

export function AvatarPicker({ path, savedPath, onChange, name, seed, onBusyChange, error }: AvatarPickerProps) {
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const uploadedNotSaved = useRef<string | null>(null)

  function setBusyState(next: boolean) {
    setBusy(next)
    onBusyChange?.(next)
  }

  async function discardPending() {
    const pending = uploadedNotSaved.current
    uploadedNotSaved.current = null
    if (pending && pending !== savedPath) await removeUploadedMedia('avatars', [pending])
  }

  async function choose() {
    setLocalError(null)
    const picked = await pickMedia({ square: true })
    if (picked.status === 'cancelled') return
    if (picked.status === 'error') return setLocalError(picked.message)
    setBusyState(true)
    setPreview(picked.items[0].uri)
    try {
      const [uploaded] = await uploadMedia('avatars', picked.items)
      await discardPending()
      uploadedNotSaved.current = uploaded.path
      onChange(uploaded.path)
    } catch (uploadError) {
      setLocalError(uploadError instanceof MediaError ? uploadError.message : 'L’envoi de la photo a échoué. Réessaie.')
    } finally {
      setPreview(null)
      setBusyState(false)
    }
  }

  async function remove() {
    await discardPending()
    onChange(null)
  }

  const shownError = localError ?? error ?? null
  return (
    <View style={styles.row}>
      <View>
        <Avatar path={path} uri={preview} name={name || '?'} seed={seed} size={88} decorative />
        {busy ? (
          <View style={[styles.busy, { backgroundColor: 'rgba(14, 13, 34, 0.55)' }]}>
            <ActivityIndicator color={brand.cream} accessibilityLabel="Envoi de la photo…" />
          </View>
        ) : null}
      </View>
      <View style={styles.side}>
        <Text variant="bodyStrong">
          Photo de profil <Text variant="meta">(facultative)</Text>
        </Text>
        <View style={styles.actions}>
          <Button
            label={path ? 'Changer la photo' : 'Choisir une photo'}
            variant="secondary"
            size="sm"
            icon={Camera}
            disabled={busy}
            onPress={choose}
          />
          {path ? <Button label="Retirer" variant="ghost" size="sm" icon={Trash2} disabled={busy} onPress={remove} /> : null}
        </View>
        {shownError ? (
          <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
            {shownError}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  side: { flex: 1, gap: space[2] },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  busy: { ...StyleSheet.absoluteFill, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
})
