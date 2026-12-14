// Propriétaire : MOBILE-SOCIAL
/**
 * Mon profil : photo, nom, pseudo, bio, recherche, ville, situation, « Je peux aider pour… »
 * (Coups de pouce, v1.1 : COMMU), comme le formulaire de /parametres du site. Enregistrement par
 * updateMyProfile, puis relecture du profil (en-tête, Mon espace, page de profil). Bouton
 * « Voir mon profil ».
 */
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import Eye from 'lucide-react-native/icons/eye'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { AvatarPicker } from '@/features/compte/AvatarPicker'
import { UsernameField } from '@/features/compte/UsernameField'
import {
  isProfileDirty,
  profileValues,
  toggleHelpTopic,
  updateMyProfile,
  type ProfileField,
  type ProfileValues,
} from '@/features/parametres/profile'
import { useAuth } from '@/lib/auth'
import { queryKeys } from '@/lib/query'
import { LIMITS } from '@/shared/config/policy'
import { HELP_TOPICS, HELP_TOPICS_MAX, HELP_TOPIC_LABELS, PROFILE_STATUS_OPTIONS } from '@/shared/profiles/types'
import { radii, space, useTheme } from '@/theme'
import { Button, Chip, EmptyState, Screen, Text, TextArea, TextField, useToast } from '@/ui'
import UserRound from 'lucide-react-native/icons/user-round'

type FieldErrors = Partial<Record<ProfileField, string>>

export default function ProfileSettings() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { colors } = useTheme()
  const { user, profile, refreshProfile, isSuspended } = useAuth()
  // Valeurs initiales seulement : la saisie n'est pas réécrite si le profil est relu.
  const [values, setValues] = useState<ProfileValues>(() => profileValues(profile))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)

  if (!user || !profile) {
    return (
      <Screen largeTitle={false}>
        <EmptyState icon={UserRound} title="Ton profil n’a pas pu s’afficher" message="Vérifie ta connexion, puis réessaie." action={{ label: 'Réessayer', onPress: () => void refreshProfile() }} />
      </Screen>
    )
  }

  const set = <K extends ProfileField>(field: K, value: ProfileValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const dirty = isProfileDirty(values, profile)

  const save = async () => {
    if (saving || avatarBusy) return
    setSaving(true)
    setFormError(null)
    const result = await updateMyProfile(user.id, values, profile)
    if (!result.ok) {
      setSaving(false)
      setErrors(result.fieldErrors)
      setFormError(result.message)
      return
    }
    const fresh = await refreshProfile().catch(() => null)
    // Page de profil et « Qui peut m'aider ? » : relues à la prochaine visite.
    void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.all })
    setSaving(false)
    setErrors({})
    if (fresh) setValues(profileValues(fresh))
    toast.show({ message: 'Profil enregistré', tone: 'success' })
  }

  return (
    <Screen largeTitle={false} contentStyle={styles.content} testID="profile-settings">
      <Text tone="muted">Ce que les autres membres voient.</Text>
      {isSuspended ? (
        <Text variant="meta" tone="warning">
          Ton compte est suspendu : tu ne peux pas modifier ton profil pour l’instant.
        </Text>
      ) : null}

      <AvatarPicker
        path={values.avatar_path || null}
        savedPath={profile.avatar_path}
        onChange={(path) => set('avatar_path', path ?? '')}
        name={values.display_name || 'Toi'}
        seed={user.id}
        onBusyChange={setAvatarBusy}
        error={errors.avatar_path}
      />

      <TextField
        label="Ton nom"
        hint="Ton prénom, ou le nom sous lequel on te connaît."
        required
        value={values.display_name}
        onChangeText={(text) => set('display_name', text)}
        error={errors.display_name}
        maxLength={LIMITS.displayName}
        autoComplete="name"
        textContentType="name"
      />

      <UsernameField value={values.username} onChange={(text) => set('username', text)} suggestFrom={values.display_name} city={values.city} error={errors.username} />

      <TextArea
        label="Bio"
        optional
        hint="Quelques mots sur toi, ce que tu cherches, ce que tu sais faire."
        value={values.bio}
        onChangeText={(text) => set('bio', text)}
        error={errors.bio}
        maxLength={LIMITS.bio}
        minLines={3}
      />

      <TextField
        label="Je cherche dans…"
        hint="Un métier, un secteur, un type de contrat."
        optional
        value={values.job_search}
        onChangeText={(text) => set('job_search', text)}
        error={errors.job_search}
        placeholder="Vente, logistique, alternance en compta…"
        maxLength={LIMITS.jobSearch}
        showCount
      />

      <TextField
        label="Ta ville"
        hint="Juste la ville : jamais ton adresse."
        optional
        value={values.city}
        onChangeText={(text) => set('city', text)}
        error={errors.city}
        placeholder="Lyon"
        maxLength={LIMITS.city}
        autoComplete="off"
        textContentType="addressCity"
      />

      <View style={styles.group}>
        <Text variant="bodyStrong" accessibilityRole="header">
          Ta situation <Text tone="danger">*</Text>
        </Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Ta situation, obligatoire" style={styles.chips}>
          {PROFILE_STATUS_OPTIONS.map((option) => (
            <Chip key={option.value} role="radio" label={option.label} selected={values.status === option.value} onPress={() => set('status', option.value)} />
          ))}
        </View>
        {errors.status ? (
          <Text tone="danger" variant="meta" accessibilityRole="alert">
            {errors.status}
          </Text>
        ) : null}
      </View>

      <View style={styles.group} testID="help-topics-picker">
        <Text variant="bodyStrong" accessibilityRole="header">
          Je peux aider pour… <Text tone="muted">(facultatif)</Text>
        </Text>
        <Text variant="meta">
          Jusqu’à {HELP_TOPICS_MAX} sujets ({values.help_topics.length}/{HELP_TOPICS_MAX}). Les membres qui cherchent un coup de pouce
          pourront te trouver.
        </Text>
        <View style={styles.chips}>
          {HELP_TOPICS.map((topic) => {
            const selected = values.help_topics.includes(topic)
            const full = !selected && values.help_topics.length >= HELP_TOPICS_MAX
            return (
              <Chip
                key={topic}
                label={HELP_TOPIC_LABELS[topic]}
                selected={selected}
                tone="accent"
                accessibilityHint={full ? `${HELP_TOPICS_MAX} sujets maximum : retire-en un d’abord.` : undefined}
                onPress={() => {
                  if (full) {
                    toast.show({ message: `${HELP_TOPICS_MAX} sujets maximum : retire-en un d’abord.`, tone: 'info' })
                    return
                  }
                  set('help_topics', toggleHelpTopic(values.help_topics, topic))
                }}
                testID={`help-topic-${topic}`}
              />
            )
          })}
        </View>
        {errors.help_topics ? (
          <Text tone="danger" variant="meta" accessibilityRole="alert">
            {errors.help_topics}
          </Text>
        ) : null}
      </View>

      {formError ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.alert, { backgroundColor: colors.dangerSoft }]}>
          <Text tone="danger" variant="bodyStrong">
            {formError}
          </Text>
        </View>
      ) : null}

      <Button
        label={avatarBusy ? 'Envoi de la photo…' : 'Enregistrer'}
        size="lg"
        block
        loading={saving}
        loadingLabel="Enregistrement…"
        disabled={!dirty || avatarBusy}
        onPress={() => void save()}
        testID="profile-save"
      />
      <Button
        label="Voir mon profil"
        variant="ghost"
        icon={Eye}
        onPress={() => router.push({ pathname: '/u/[username]', params: { username: profile.username } })}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[5], paddingBottom: space[10] },
  group: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  alert: { borderRadius: radii.field, padding: space[3] },
})
