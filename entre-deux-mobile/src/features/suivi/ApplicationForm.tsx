/**
 * Formulaire d'une candidature (Mon suivi) : création, modification, pré-remplissage depuis une
 * offre (« Je postule, je le suis »). Tout reste sur le téléphone.
 *
 * Pas de sélecteur de date installé : les dates se règlent jour par jour (−/+, « Aujourd’hui »,
 * « +7 j »), et VoiceOver les règle avec un balayage vertical (rôle « adjustable »).
 */
import { useRouter } from 'expo-router'
import Minus from 'lucide-react-native/icons/minus'
import Plus from 'lucide-react-native/icons/plus'
import Trash2 from 'lucide-react-native/icons/trash-2'
import { useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { CONTRACT_LABELS } from '@/shared/labels'
import { Constants } from '@/shared/database.types'
import type { ContractType } from '@/shared/labels'
import { radii, space, useTheme } from '@/theme'
import { Button, Card, Chip, IconButton, Screen, Switch, Text, TextArea, TextField, confirm, useToast } from '@/ui'
import { hapticSelection } from '@/features/taff/haptics'
import { CelebrationContent } from './Celebration'
import { DEFAULT_FOLLOW_UP_DAYS, addDays, formatDayRelative, toLocalDate, type LocalDate } from './dates'
import {
  APPLICATION_STATUSES,
  FOLLOW_UP_STATUSES,
  STATUS_LABELS,
  STATUS_TONES,
  SUIVI_LIMITS,
  type Application,
  type ApplicationFieldErrors,
  type ApplicationInput,
  type ApplicationStatus,
} from './store'
import { reminderMessage, useSuivi } from './useSuivi'

const CONTRACTS = Constants.public.Enums.contract_type

/** Pré-remplissage venu d'une offre (paramètres de route). */
export type ApplicationPrefill = {
  offerId?: string
  company?: string
  title?: string
  contract?: string
  url?: string
}

function isContract(value: string | undefined): value is ContractType {
  return CONTRACTS.some((contract) => contract === value)
}

/** Valeurs de départ du formulaire. */
export function initialApplicationInput(existing: Application | undefined, prefill: ApplicationPrefill, today: LocalDate): ApplicationInput {
  if (existing) {
    return {
      company: existing.company,
      title: existing.title,
      contract: existing.contract,
      url: existing.url ?? '',
      status: existing.status,
      sentOn: existing.sentOn,
      followUpOn: existing.followUpOn,
      remind: existing.remind,
      notes: existing.notes,
      offerId: existing.offerId,
    }
  }
  const fromOffer = Boolean(prefill.offerId)
  return {
    company: (prefill.company ?? '').slice(0, SUIVI_LIMITS.company),
    title: (prefill.title ?? '').slice(0, SUIVI_LIMITS.title),
    contract: isContract(prefill.contract) ? prefill.contract : null,
    url: (prefill.url ?? '').slice(0, SUIVI_LIMITS.url),
    // Depuis une offre, on note souvent AVANT d'envoyer ; sinon, la candidature est déjà partie.
    status: fromOffer ? 'a_envoyer' : 'envoyee',
    sentOn: fromOffer ? null : today,
    followUpOn: fromOffer ? null : addDays(today, DEFAULT_FOLLOW_UP_DAYS),
    remind: true,
    notes: '',
    offerId: prefill.offerId ?? null,
  }
}

/** Changement de statut dans le formulaire : propose les dates attendues, sans rien écraser. */
export function withStatus(input: ApplicationInput, status: ApplicationStatus, today: LocalDate): ApplicationInput {
  if (status === 'a_envoyer') return { ...input, status }
  const sentOn = input.sentOn ?? today
  const followUpOn = input.followUpOn ?? (FOLLOW_UP_STATUSES.includes(status) ? addDays(sentOn, DEFAULT_FOLLOW_UP_DAYS) : null)
  return { ...input, status, sentOn, followUpOn }
}

/** Date d'envoi déplacée : la relance suit si elle était à la valeur par défaut (+7 jours). */
export function withSentOn(input: ApplicationInput, sentOn: LocalDate): ApplicationInput {
  const followsDefault = !input.followUpOn || (input.sentOn !== null && input.followUpOn === addDays(input.sentOn, DEFAULT_FOLLOW_UP_DAYS))
  return { ...input, sentOn, followUpOn: followsDefault ? addDays(sentOn, DEFAULT_FOLLOW_UP_DAYS) : input.followUpOn }
}

type Props = {
  existing?: Application
  prefill: ApplicationPrefill
}

export function ApplicationForm({ existing, prefill }: Props) {
  const router = useRouter()
  const toast = useToast()
  const { colors } = useTheme()
  const suivi = useSuivi()
  const [today] = useState(() => toLocalDate(new Date()))
  const [input, setInput] = useState<ApplicationInput>(() => initialApplicationInput(existing, prefill, today))
  const [errors, setErrors] = useState<ApplicationFieldErrors>({})
  const [saving, setSaving] = useState(false)
  const [hiredTitle, setHiredTitle] = useState<string | null>(null)

  const set = <K extends keyof ApplicationInput>(key: K, value: ApplicationInput[K]) => {
    setInput((current) => ({ ...current, [key]: value }))
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/taff', params: { segment: 'suivi' } }))

  const submit = async () => {
    if (saving) return
    setSaving(true)
    try {
      const result = await suivi.save(input, existing?.id)
      if (!result.ok) {
        setErrors(result.errors)
        toast.show({ message: 'Vérifie les champs signalés.', tone: 'danger' })
        return
      }
      if (result.hired) {
        setHiredTitle(result.application.title)
        return
      }
      toast.show({ message: reminderMessage(result.outcome, result.application), tone: 'success' })
      close()
    } catch {
      toast.show({ message: 'Impossible d’enregistrer sur ce téléphone. Réessaie dans un instant.', tone: 'danger' })
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!existing) return
    const ok = await confirm({
      title: 'Supprimer cette candidature ?',
      message: `Ta candidature chez ${existing.company} sera retirée de ton suivi, avec son rappel.`,
      confirmLabel: 'Supprimer',
      cancelLabel: 'Garder',
      destructive: true,
    })
    if (!ok) return
    await suivi.remove(existing.id)
    toast.show({ message: 'Candidature supprimée', tone: 'info' })
    close()
  }

  if (hiredTitle !== null) {
    return (
      <Screen title="Bravo !" largeTitle={false}>
        <CelebrationContent jobTitle={hiredTitle} onClose={close} />
      </Screen>
    )
  }

  const followUp = FOLLOW_UP_STATUSES.includes(input.status)
  const sent = input.status !== 'a_envoyer'

  return (
    <Screen title={existing ? 'Modifier la candidature' : 'Nouvelle candidature'} largeTitle={false} testID="application-form">
      <TextField
        label="Entreprise (ou agence)"
        value={input.company}
        onChangeText={(value) => set('company', value)}
        maxLength={SUIVI_LIMITS.company}
        error={errors.company}
        required
        autoCapitalize="words"
        testID="application-company"
      />
      <TextField
        label="Poste visé"
        value={input.title}
        onChangeText={(value) => set('title', value)}
        maxLength={SUIVI_LIMITS.title}
        error={errors.title}
        required
        testID="application-title"
      />

      <View style={styles.group}>
        <Text variant="bodyStrong">Contrat</Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Contrat">
          <Chip label="Je ne sais pas" role="radio" selected={input.contract === null} onPress={() => set('contract', null)} />
          {CONTRACTS.map((contract) => (
            <Chip key={contract} label={CONTRACT_LABELS[contract]} role="radio" selected={input.contract === contract} onPress={() => set('contract', contract)} />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <Text variant="bodyStrong">Où en es-tu ?</Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Statut">
          {APPLICATION_STATUSES.map((status) => (
            <Chip
              key={status}
              label={STATUS_LABELS[status]}
              tone={STATUS_TONES[status]}
              role="radio"
              selected={input.status === status}
              onPress={() => {
                hapticSelection()
                setInput((current) => withStatus(current, status, today))
              }}
              testID={`application-status-${status}`}
            />
          ))}
        </View>
      </View>

      {sent && input.sentOn ? (
        <DayStepper label="Envoyée le" value={input.sentOn} max={today} today={today} onChange={(value) => setInput((current) => withSentOn(current, value))} testID="application-sent" />
      ) : null}

      {followUp ? (
        <Card variant="flat">
          <DayStepper
            label="Relancer le"
            value={input.followUpOn ?? addDays(input.sentOn ?? today, DEFAULT_FOLLOW_UP_DAYS)}
            min={input.sentOn ?? undefined}
            today={today}
            onChange={(value) => set('followUpOn', value)}
            quickDays={DEFAULT_FOLLOW_UP_DAYS}
            error={errors.followUpOn}
            testID="application-follow-up"
          />
          <View style={styles.remindRow}>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Me le rappeler</Text>
              <Text variant="meta">
                {Platform.OS === 'web'
                  ? 'Les rappels fonctionnent sur l’appli iPhone.'
                  : 'Une notification ce jour-là, vers 10 h. Elle reste sur ton téléphone.'}
              </Text>
            </View>
            <Switch
              accessibilityLabel="Me rappeler de relancer"
              value={input.remind}
              onValueChange={(value) => set('remind', value)}
              testID="application-remind"
            />
          </View>
        </Card>
      ) : null}

      <TextField
        label="Lien de l’annonce"
        value={input.url}
        onChangeText={(value) => set('url', value)}
        maxLength={SUIVI_LIMITS.url}
        error={errors.url}
        optional
        hint="Adresse en https://"
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        testID="application-url"
      />
      <TextArea
        label="Notes"
        value={input.notes}
        onChangeText={(value) => set('notes', value)}
        maxLength={SUIVI_LIMITS.notes}
        error={errors.notes}
        optional
        showCount
        hint="Personne à contacter, questions à poser… Rien ne quitte ton téléphone."
        testID="application-notes"
      />

      <Button
        label={existing ? 'Enregistrer' : 'Ajouter à mon suivi'}
        onPress={() => void submit()}
        loading={saving}
        loadingLabel="Enregistrement…"
        block
        size="lg"
        testID="application-save"
      />
      {existing ? <Button label="Supprimer la candidature" icon={Trash2} variant="danger" onPress={() => void remove()} block /> : null}
      <View style={[styles.privacy, { backgroundColor: colors.surface2 }]}>
        <Text variant="meta">Mon suivi reste sur ce téléphone : personne d’autre ne le voit.</Text>
      </View>
    </Screen>
  )
}

type StepperProps = {
  label: string
  value: LocalDate
  today: LocalDate
  onChange: (value: LocalDate) => void
  min?: LocalDate
  max?: LocalDate
  /** Raccourci « +N j » (à partir de la date d'envoi ou d'aujourd'hui). */
  quickDays?: number
  error?: string
  testID?: string
}

/** Réglage d'une date jour par jour. */
export function DayStepper({ label, value, today, onChange, min, max, quickDays, error, testID }: StepperProps) {
  const { colors } = useTheme()
  const clamp = (next: LocalDate) => (min && next < min ? min : max && next > max ? max : next)
  const step = (days: number) => {
    const next = clamp(addDays(value, days))
    if (next !== value) {
      hapticSelection()
      onChange(next)
    }
  }
  const text = formatDayRelative(value)
  const canDecrease = !min || value > min
  const canIncrease = !max || value < max

  return (
    <View style={styles.group} testID={testID}>
      <Text variant="bodyStrong">{label}</Text>
      <View style={[styles.stepper, { borderColor: error ? colors.danger : colors.line, backgroundColor: colors.surface }]}>
        <IconButton icon={Minus} accessibilityLabel={`${label} : un jour plus tôt`} onPress={() => step(-1)} disabled={!canDecrease} testID={testID ? `${testID}-minus` : undefined} />
        <View
          style={styles.stepperValue}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => step(event.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <Text variant="bodyStrong" align="center" testID={testID ? `${testID}-value` : undefined}>
            {text}
          </Text>
        </View>
        <IconButton icon={Plus} accessibilityLabel={`${label} : un jour plus tard`} onPress={() => step(1)} disabled={!canIncrease} testID={testID ? `${testID}-plus` : undefined} />
      </View>
      <View style={styles.chips}>
        {value !== clamp(today) ? <Chip label="Aujourd’hui" onPress={() => onChange(clamp(today))} /> : null}
        {quickDays ? <Chip label={`+${quickDays} j`} onPress={() => onChange(clamp(addDays(min ?? today, quickDays)))} /> : null}
      </View>
      {error ? (
        <Text variant="meta" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radii.field, paddingHorizontal: space[1] },
  stepperValue: { flex: 1, minHeight: 44, justifyContent: 'center' },
  remindRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginTop: space[3] },
  flex: { flex: 1 },
  privacy: { borderRadius: radii.field, padding: space[3] },
})
