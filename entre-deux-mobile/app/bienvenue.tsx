/**
 * Inscription (« Bienvenue ») : mêmes champs, règles et messages que le site
 * (src/app/(app)/bienvenue/page.tsx et components/profile/onboarding-form.tsx).
 * Logique : src/features/compte/onboarding.ts. Propriétaire : MOBILE-SOCLE.
 *
 * Quand l'enregistrement réussit, `refreshProfile()` relit le profil : `onboarded_at` est rempli,
 * la garde de session passe à l'espace membre et ouvre le fil.
 */
import ArrowRight from 'lucide-react-native/icons/arrow-right'
import LogOut from 'lucide-react-native/icons/log-out'
import type { User } from '@supabase/supabase-js'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { AvatarPicker } from '@/features/compte/AvatarPicker'
import { LegalLinks } from '@/features/compte/LegalLinks'
import { UsernameField } from '@/features/compte/UsernameField'
import { completeOnboarding, type OnboardingField, type OnboardingValues } from '@/features/compte/onboarding'
import { PROVISIONAL_DISPLAY_NAME, PROVISIONAL_USERNAME, useAuth, type MyProfile } from '@/lib/auth'
import { LIMITS, MIN_SIGNUP_AGE } from '@/shared/config/policy'
import { PROFILE_STATUS_OPTIONS } from '@/shared/profiles/types'
import { radii, space, useTheme } from '@/theme'
import { Button, Checkbox, Chip, LogoMark, Screen, Text, TextField } from '@/ui'

type FieldErrors = Partial<Record<OnboardingField, string>>

/** Préremplissage du site : pseudo et nom provisoires ignorés ; nom donné par Apple ou Google sinon. */
function initialValues(user: User | null, profile: MyProfile | null): OnboardingValues {
  const metadataName = typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : ''
  return {
    username: profile && !PROVISIONAL_USERNAME.test(profile.username) ? profile.username : '',
    display_name:
      profile && profile.display_name !== PROVISIONAL_DISPLAY_NAME ? profile.display_name : metadataName.slice(0, LIMITS.displayName),
    avatar_path: profile?.avatar_path ?? '',
    job_search: profile?.job_search ?? '',
    city: profile?.city ?? '',
    status: profile?.status ?? '',
    age: false,
    terms: false,
  }
}

export default function Bienvenue() {
  const { user, profile, refreshProfile, signOut } = useAuth()
  const { colors } = useTheme()

  // Valeurs initiales seulement : la saisie n'est pas réécrite si le profil est relu.
  const [values, setValues] = useState<OnboardingValues>(() => initialValues(user, profile))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)

  const set = <K extends OnboardingField>(field: K, value: OnboardingValues[K]) => {
    setValues((current) => ({ ...current, [field]: value }))
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }))
  }

  const submit = async () => {
    if (!user || !profile || submitting || avatarBusy) return
    setSubmitting(true)
    setFormError(null)
    const result = await completeOnboarding(user.id, values, profile)
    if (result.ok) {
      await refreshProfile()
      setSubmitting(false)
      return
    }
    setSubmitting(false)
    setErrors(result.fieldErrors)
    setFormError(result.message)
  }

  const seed = user?.id

  return (
    <Screen safeEdges={['top', 'bottom']} contentStyle={styles.content}>
      <View style={styles.header}>
        <LogoMark size={44} />
        <Text eyebrow tone="accent">
          Dernière étape
        </Text>
        <Text variant="display">Bienvenue sur Entre-Deux</Text>
        <Text tone="muted">
          Présente-toi en quelques mots : ça aide les autres à savoir à qui ils parlent. Tu pourras tout modifier plus tard dans
          tes paramètres.
        </Text>
      </View>

      <AvatarPicker
        path={values.avatar_path || null}
        savedPath={profile?.avatar_path ?? null}
        onChange={(path) => set('avatar_path', path ?? '')}
        name={values.display_name || 'Toi'}
        seed={seed}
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
        placeholder="Lina B."
        maxLength={LIMITS.displayName}
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        testID="bienvenue-nom"
      />

      <UsernameField
        value={values.username}
        onChange={(text) => set('username', text)}
        suggestFrom={values.display_name}
        city={values.city}
        error={errors.username}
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
            <Chip
              key={option.value}
              role="radio"
              label={option.label}
              selected={values.status === option.value}
              onPress={() => set('status', option.value)}
            />
          ))}
        </View>
        {errors.status ? (
          <Text tone="danger" variant="meta" accessibilityRole="alert">
            {errors.status}
          </Text>
        ) : null}
      </View>

      <View style={[styles.consents, { backgroundColor: colors.surface2 }]}>
        <Checkbox
          checked={values.age}
          onChange={(checked) => set('age', checked)}
          label={`J’ai ${MIN_SIGNUP_AGE} ans ou plus.`}
          description={`On ne te demande pas ta date de naissance. Entre-Deux est réservé aux personnes de ${MIN_SIGNUP_AGE} ans et plus.`}
          error={errors.age}
          testID="bienvenue-age"
        />
        <Checkbox
          checked={values.terms}
          onChange={(checked) => set('terms', checked)}
          label="J’ai lu et j’accepte les conditions d’utilisation et la politique de confidentialité."
          error={errors.terms}
          testID="bienvenue-cgu"
        />
        <LegalLinks />
      </View>

      {formError ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.alert, { backgroundColor: colors.dangerSoft }]}>
          <Text tone="danger" variant="bodyStrong">
            {formError}
          </Text>
        </View>
      ) : null}

      <Button
        label={avatarBusy ? 'Envoi de la photo…' : 'C’est parti'}
        size="lg"
        block
        iconRight={ArrowRight}
        loading={submitting}
        loadingLabel="Création de ton profil…"
        disabled={avatarBusy}
        onPress={() => void submit()}
        testID="bienvenue-valider"
      />
      {/* Sortie possible sans accepter (moins de 15 ans, par exemple), comme sur le site. */}
      <Button
        label="Pas maintenant, me déconnecter"
        variant="ghost"
        size="sm"
        icon={LogOut}
        style={styles.centered}
        onPress={() => void signOut()}
      />
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { gap: space[5], paddingBottom: space[10] },
  header: { gap: space[2], marginBottom: space[2] },
  group: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  consents: { gap: space[3], borderRadius: radii.card, padding: space[4] },
  alert: { borderRadius: 16, paddingHorizontal: space[4], paddingVertical: space[3] },
  centered: { alignSelf: 'center' },
})
