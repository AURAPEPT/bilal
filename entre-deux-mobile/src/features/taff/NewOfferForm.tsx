/**
 * « Publier un bon plan » (/taff/nouveau) : mêmes champs, règles et messages que le formulaire du
 * site (src/components/taff/offer-form.tsx). La base revérifie tout : contraintes, RLS, filtre de
 * contenu (`content_filtered`), limite de 10 offres par jour (`rate_limited`) ; ces refus
 * s'affichent en clair en haut du formulaire (humanizeError).
 */
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import AlertTriangle from 'lucide-react-native/icons/triangle-alert'
import Building2 from 'lucide-react-native/icons/building-2'
import Link2 from 'lucide-react-native/icons/link-2'
import MapPin from 'lucide-react-native/icons/map-pin'
import Wallet from 'lucide-react-native/icons/wallet'
import { useMemo, useState } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { formatShortDate } from '@/features/posts/format'
import { useAuth } from '@/lib/auth'
import { LIMITS } from '@/shared/config/policy'
import { Constants } from '@/shared/database.types'
import { CONTRACT_LABELS } from '@/shared/labels'
import {
  OFFER_CERTIFICATION_LABEL,
  OFFER_DURATION_OPTIONS,
  OFFER_FIELD_TEXT as T,
  findOfferWarnings,
  offerExpiryText,
} from '@/shared/offers/rules'
import { radii, space, useTheme } from '@/theme'
import { Button, Checkbox, Chip, Screen, Text, TextArea, TextField, useToast } from '@/ui'
import { createOffer } from './api'
import { hapticSuccess } from './haptics'
import { offerErrorMessage } from './hooks'
import { offerKeys } from './keys'
import { RulesNotice } from './Notices'
import { EMPTY_OFFER_FORM, OFFER_FORM_ERROR, offerExpiresAt, validateOfferForm, type OfferFormErrors, type OfferFormInput } from './offerForm'

const CONTRACTS = Constants.public.Enums.contract_type

export const OFFER_SUSPENDED_TEXT =
  'Ton compte est suspendu : tu ne peux pas publier d’offre pour l’instant. Tu peux toujours lire la décision dans l’espace Modération.'
export const OFFER_PUBLISHED_TEXT = 'Ton bon plan est publié. Merci pour le coup de main !'

export function NewOfferForm() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { colors } = useTheme()
  const { user, isSuspended } = useAuth()
  const [input, setInput] = useState<OfferFormInput>(EMPTY_OFFER_FORM)
  const [errors, setErrors] = useState<OfferFormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [now] = useState(() => Date.now())

  const warnings = useMemo(
    () => findOfferWarnings({ title: input.title, company: input.company, description: input.description, contact: input.contact, salary: input.salary }),
    [input.title, input.company, input.description, input.contact, input.salary],
  )
  const expiry = offerExpiryText(formatShortDate(offerExpiresAt(input.duration, now), now))
  const isInterim = input.contract === 'interim'

  const set = <K extends keyof OfferFormInput>(key: K, value: OfferFormInput[K]) => {
    setInput((current) => ({ ...current, [key]: value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/taff'))

  const fail = (message: string) => {
    setFormError(message)
    AccessibilityInfo.announceForAccessibility(message)
  }

  const submit = async () => {
    if (publishing || !user) return
    const checked = validateOfferForm(input)
    if (!checked.ok) {
      setErrors(checked.errors)
      fail(OFFER_FORM_ERROR)
      return
    }
    setErrors({})
    setFormError(null)
    setPublishing(true)
    try {
      const id = await createOffer(user.id, checked.value)
      await queryClient.invalidateQueries({ queryKey: offerKeys.all })
      hapticSuccess()
      toast.show({ message: OFFER_PUBLISHED_TEXT, tone: 'success' })
      close()
      return id
    } catch (error) {
      fail(offerErrorMessage(error))
    } finally {
      setPublishing(false)
    }
  }

  if (isSuspended) {
    return (
      <Screen title="Publier une offre" largeTitle={false}>
        <View style={[styles.box, { backgroundColor: colors.warningSoft }]} accessibilityRole="alert">
          <Text variant="bodyStrong" tone="warning">
            {OFFER_SUSPENDED_TEXT}
          </Text>
        </View>
      </Screen>
    )
  }

  return (
    <Screen title="Publier une offre" largeTitle={false} testID="new-offer">
      <RulesNotice />

      {formError ? (
        <View style={[styles.box, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert" testID="new-offer-error">
          <Text variant="bodyStrong" tone="danger">
            {formError}
          </Text>
        </View>
      ) : null}

      <View style={styles.group}>
        <Text variant="bodyStrong">
          {T.contract.label}
          <Text tone="danger"> *</Text>
        </Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={T.contract.label}>
          {CONTRACTS.map((contract) => (
            <Chip
              key={contract}
              label={CONTRACT_LABELS[contract]}
              role="radio"
              selected={input.contract === contract}
              onPress={() => set('contract', contract)}
              testID={`new-offer-contract-${contract}`}
            />
          ))}
        </View>
        {errors.contract ? (
          <Text variant="meta" tone="danger">
            {errors.contract}
          </Text>
        ) : null}
      </View>

      <TextField
        label={T.title.label}
        hint={T.title.hint}
        value={input.title}
        onChangeText={(value) => set('title', value)}
        maxLength={LIMITS.offerTitle}
        error={errors.title}
        required
        testID="new-offer-title"
      />
      <View style={styles.group}>
        <TextField
          label={isInterim ? T.company.interimLabel : T.company.label}
          hint={T.company.hint}
          icon={Building2}
          value={input.company}
          onChangeText={(value) => set('company', value)}
          maxLength={LIMITS.offerCompany}
          error={errors.company}
          required
          autoCapitalize="words"
          textContentType="organizationName"
          testID="new-offer-company"
        />
        {isInterim ? <Text variant="meta">Sur l’offre, on affichera : « nom de l’agence · entreprise de travail temporaire ».</Text> : null}
      </View>
      <TextField
        label={T.city.label}
        placeholder={T.city.placeholder}
        icon={MapPin}
        value={input.city}
        onChangeText={(value) => set('city', value)}
        maxLength={LIMITS.offerCity}
        error={errors.city}
        required
        textContentType="addressCity"
        testID="new-offer-city"
      />
      <TextField
        label={T.salary.label}
        hint={T.salary.hint}
        placeholder={T.salary.placeholder}
        icon={Wallet}
        value={input.salary}
        onChangeText={(value) => set('salary', value)}
        maxLength={LIMITS.offerSalary}
        error={errors.salary}
        optional
      />
      <TextArea
        label={T.description.label}
        hint={T.description.hint}
        placeholder={T.description.placeholder}
        value={input.description}
        onChangeText={(value) => set('description', value)}
        maxLength={LIMITS.offerDescription}
        error={errors.description}
        required
        showCount
        testID="new-offer-description"
      />
      <TextField
        label={T.url.label}
        hint={T.url.hint}
        placeholder="https://"
        icon={Link2}
        value={input.url}
        onChangeText={(value) => set('url', value)}
        maxLength={LIMITS.offerUrl}
        error={errors.url}
        optional
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="URL"
      />
      <TextField
        label={T.contact.label}
        hint={T.contact.hint}
        value={input.contact}
        onChangeText={(value) => set('contact', value)}
        maxLength={LIMITS.offerContact}
        error={errors.contact}
        optional
        autoCapitalize="none"
      />

      <View style={styles.group}>
        <Text variant="bodyStrong">{T.duration.label}</Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={T.duration.label}>
          {OFFER_DURATION_OPTIONS.map((days) => (
            <Chip key={days} label={`${days} jours`} role="radio" selected={input.duration === days} onPress={() => set('duration', days)} />
          ))}
        </View>
        <Text variant="meta">{expiry}</Text>
        {errors.duration ? (
          <Text variant="meta" tone="danger">
            {errors.duration}
          </Text>
        ) : null}
      </View>

      {warnings.length > 0 ? (
        <View style={[styles.box, styles.warning, { backgroundColor: colors.warningSoft, borderColor: colors.line }]} accessibilityLiveRegion="polite" testID="new-offer-warnings">
          <AlertTriangle color={colors.warning} size={20} aria-hidden />
          <View style={styles.flex}>
            <Text variant="bodyStrong">À vérifier avant de publier</Text>
            {warnings.map((warning) => (
              <Text key={warning} variant="meta" tone="ink">
                • {warning}
              </Text>
            ))}
          </View>
        </View>
      ) : null}

      <Checkbox
        checked={input.certify}
        onChange={(value) => set('certify', value)}
        label={OFFER_CERTIFICATION_LABEL}
        error={errors.certify}
        testID="new-offer-certify"
      />

      <Button
        label="Publier le bon plan"
        onPress={() => void submit()}
        loading={publishing}
        loadingLabel="Publication…"
        block
        size="lg"
        testID="new-offer-submit"
      />
      <Button label="Annuler" variant="ghost" onPress={close} block />
    </Screen>
  )
}

const styles = StyleSheet.create({
  group: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  box: { borderRadius: radii.field, padding: space[3] },
  warning: { flexDirection: 'row', gap: space[3], borderWidth: StyleSheet.hairlineWidth },
  flex: { flex: 1, gap: space[1] },
})
