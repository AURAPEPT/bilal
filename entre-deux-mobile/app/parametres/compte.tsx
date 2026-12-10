// Propriétaire : MOBILE-SOCIAL
/**
 * Mon compte : e-mail de connexion, « Télécharger mes données » (export JSON partagé),
 * « Effacer mon suivi de candidatures » (données de l'appareil), déconnexion, et suppression
 * définitive du compte (pseudo à taper ; nouvelle autorisation Apple pour les comptes Apple).
 */
import Download from 'lucide-react-native/icons/download'
import Eraser from 'lucide-react-native/icons/eraser'
import LogOut from 'lucide-react-native/icons/log-out'
import Trash2 from 'lucide-react-native/icons/trash-2'
import { useState, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { hasAppleIdentity, runAccountDeletion } from '@/features/parametres/deleteAccount'
import { exportMyData } from '@/features/parametres/exportData'
import { clearSuivi } from '@/features/suivi/store'
import { api } from '@/lib/api'
import { requestAppleAuthorizationCode, useAuth } from '@/lib/auth'
import { space } from '@/theme'
import { Button, Card, Divider, Screen, Text, TextField, confirm, useToast } from '@/ui'

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card style={styles.card}>
      <Text variant="heading">{title}</Text>
      {description ? <Text variant="meta">{description}</Text> : null}
      {children}
    </Card>
  )
}

export default function AccountSettings() {
  const toast = useToast()
  const { user, profile, signOut } = useAuth()
  const [exporting, setExporting] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const username = profile?.username ?? ''

  const onExport = async () => {
    setExporting(true)
    const result = await exportMyData()
    setExporting(false)
    if (!result.ok) toast.show({ message: `Tes données n’ont pas pu être exportées. ${result.error}`, tone: 'danger' })
  }

  const onClearSuivi = async () => {
    const ok = await confirm({
      title: 'Effacer ton suivi de candidatures ?',
      message: 'Toutes les candidatures, ton objectif et les rappels enregistrés sur ce téléphone seront effacés. Rien n’est stocké sur nos serveurs.',
      confirmLabel: 'Effacer le suivi',
      destructive: true,
    })
    if (!ok || !user) return
    setClearing(true)
    await clearSuivi(user.id)
    setClearing(false)
    toast.show({ message: 'Suivi de candidatures effacé', tone: 'success' })
  }

  const onSignOut = async () => {
    const ok = await confirm({
      title: 'Te déconnecter ?',
      message: 'Tu pourras te reconnecter à tout moment avec le même compte.',
      confirmLabel: 'Me déconnecter',
      destructive: true,
    })
    if (!ok) return
    setSigningOut(true)
    await signOut()
  }

  const onDelete = async () => {
    if (deleting) return
    setDeleteError(null)
    const ok = await confirm({
      title: 'Supprimer ton compte ?',
      message: 'Tes posts, messages et photos seront effacés définitivement. Pense à télécharger tes données avant.',
      confirmLabel: 'Supprimer définitivement',
      destructive: true,
    })
    if (!ok) return
    setDeleting(true)
    const result = await runAccountDeletion(
      { confirmation, username, user },
      {
        platform: Platform.OS,
        requestAppleCode: requestAppleAuthorizationCode,
        deleteAccount: (input) => api.deleteAccount(input),
        clearDeviceData: () => clearSuivi(user?.id),
        signOut,
      },
    )
    if (result.ok) {
      toast.show({ message: 'Ton compte a été supprimé. Merci d’être passé·e par Entre-Deux. Prends soin de toi, et bonne recherche !', tone: 'success' })
      return
    }
    setDeleting(false)
    setDeleteError(result.error)
  }

  return (
    <Screen largeTitle={false} contentStyle={styles.content} testID="account-settings">
      <Section title="Connexion" description={user?.email ? undefined : 'Compte relié à Apple ou Google.'}>
        {user?.email ? (
          <Text>
            Connecté·e avec <Text variant="bodyStrong">{user.email}</Text>
          </Text>
        ) : null}
        <Button label="Me déconnecter" variant="secondary" icon={LogOut} loading={signingOut} onPress={() => void onSignOut()} />
      </Section>

      <Section title="Mes données" description="Une copie de tout ce que tu as partagé sur Entre-Deux, dans un fichier JSON.">
        <Button label="Télécharger mes données" variant="secondary" icon={Download} loading={exporting} loadingLabel="Préparation…" onPress={() => void onExport()} />
        <Divider />
        <Text variant="bodyStrong">Suivi de candidatures</Text>
        <Text variant="meta">Ton suivi est enregistré seulement sur ce téléphone.</Text>
        <Button label="Effacer mon suivi de candidatures" variant="ghost" icon={Eraser} loading={clearing} onPress={() => void onClearSuivi()} />
      </Section>

      <Section title="Supprimer mon compte">
        <Text variant="meta">
          Ton profil, tes posts, tes messages et tes photos sont effacés définitivement.{' '}
          <Text variant="meta" tone="ink">
            Pense à télécharger tes données avant de supprimer ton compte.
          </Text>
        </Text>
        <TextField
          label={`Pour confirmer, tape ton pseudo : ${username}`}
          value={confirmation}
          onChangeText={(text) => {
            setConfirmation(text)
            if (deleteError) setDeleteError(null)
          }}
          error={deleteError}
          placeholder={username}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          maxLength={41}
          disabled={deleting}
          testID="delete-confirmation"
        />
        {Platform.OS === 'ios' && hasAppleIdentity(user) ? (
          <Text variant="meta">Ton compte est relié à Apple : une confirmation Apple te sera demandée, pour couper aussi le lien avec ton identifiant Apple.</Text>
        ) : null}
        <View>
          <Button
            label="Supprimer mon compte"
            variant="danger"
            icon={Trash2}
            loading={deleting}
            loadingLabel="Suppression…"
            disabled={confirmation.trim().length === 0}
            onPress={() => void onDelete()}
            testID="delete-account"
          />
        </View>
      </Section>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[5], paddingBottom: space[10] },
  card: { gap: space[3] },
})
