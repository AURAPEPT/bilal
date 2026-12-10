/**
 * Formulaire de signalement (feuille native `/signaler`) : motifs du site, détail facultatif,
 * insertion dans `reports`. Doublon (`reports_once_per_target`) : message rassurant, pas une erreur.
 * Textes repris de src/components/report/report-dialog.tsx du site.
 * Propriétaire : MOBILE-FIL.
 */
import * as Haptics from 'expo-haptics'
import CircleCheck from 'lucide-react-native/icons/circle-check'
import Flag from 'lucide-react-native/icons/flag'
import Info from 'lucide-react-native/icons/info'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useAuth } from '@/lib/auth'
import { LIMITS } from '@/shared/config/policy'
import { MIN_TOUCH, radii, space, useTheme } from '@/theme'
import { Button, Text, TextArea, useToast } from '@/ui'
import { REPORT_REASONS, REPORT_REASON_ORDER, TARGET_NOUNS, type ReportReason, type ReportTargetType } from './reasons'
import { DUPLICATE_REPORT_MESSAGE, submitReport } from './submit'

export type ReportFormProps = {
  targetType: ReportTargetType
  targetId: string
  /** Désignation lisible, ex. « le post de Lina » (défaut : « ce post »…). */
  targetLabel?: string
  onClose: () => void
}

function ReasonOption({ reason, selected, onSelect }: { reason: ReportReason; selected: boolean; onSelect: () => void }) {
  const { colors } = useTheme()
  const { label, hint } = REPORT_REASONS[reason]
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      testID={`report-reason-${reason}`}
      style={({ pressed }) => [
        styles.option,
        {
          borderColor: selected ? colors.ink : colors.line,
          backgroundColor: selected || pressed ? colors.surface2 : colors.surface,
          borderWidth: selected ? 2 : 1,
        },
      ]}
    >
      <View style={[styles.radio, { borderColor: selected ? colors.ink : colors.lineStrong }]}>
        {selected ? <View style={[styles.radioDot, { backgroundColor: colors.ink }]} /> : null}
      </View>
      <View style={styles.optionText}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="meta">{hint}</Text>
      </View>
    </Pressable>
  )
}

function Done({ duplicate, onClose }: { duplicate: boolean; onClose: () => void }) {
  const { colors } = useTheme()
  const Icon = duplicate ? Info : CircleCheck
  return (
    <View style={styles.done} accessibilityLiveRegion="polite" testID={duplicate ? 'report-duplicate' : 'report-sent'}>
      <View style={[styles.doneIcon, { backgroundColor: duplicate ? colors.surface2 : colors.successSoft }]}>
        <Icon color={duplicate ? colors.ink : colors.success} size={30} aria-hidden />
      </View>
      <Text variant="heading" align="center">
        {duplicate ? 'C’est déjà signalé' : 'Merci, l’équipe de modération va regarder.'}
      </Text>
      <Text tone="muted" align="center">
        {duplicate
          ? DUPLICATE_REPORT_MESSAGE
          : 'Tu seras prévenu·e de la décision. Si tu te sens en danger, n’hésite pas à bloquer la personne.'}
      </Text>
      <Button label="Fermer" variant="secondary" onPress={onClose} style={styles.center} />
    </View>
  )
}

export function ReportForm({ targetType, targetId, targetLabel, onClose }: ReportFormProps) {
  const { colors } = useTheme()
  const toast = useToast()
  const { user } = useAuth()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState<'sent' | 'duplicate' | null>(null)
  const label = targetLabel?.trim() || TARGET_NOUNS[targetType]

  async function submit() {
    if (!reason) {
      setReasonError('Choisis la raison qui correspond le mieux.')
      return
    }
    setSending(true)
    setError(null)
    const result = await submitReport({ targetType, targetId, reason, details }, user?.id ?? null)
    setSending(false)
    if (result.status === 'error') {
      setError(result.message)
      return
    }
    setDone(result.status)
    if (result.status === 'sent') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      toast.show({ message: 'Signalement envoyé', tone: 'success' })
    }
  }

  if (done) return <Done duplicate={done === 'duplicate'} onClose={onClose} />

  return (
    <View style={styles.form}>
      <View style={styles.intro}>
        <Text variant="title">Signaler {TARGET_NOUNS[targetType]}</Text>
        <Text tone="muted">Ton signalement est anonyme : la personne concernée ne saura pas que c’est toi.</Text>
      </View>

      <View accessibilityRole="radiogroup" accessibilityLabel={`Pourquoi signales-tu ${label} ?`} style={styles.reasons}>
        <Text variant="bodyStrong" accessibilityElementsHidden importantForAccessibility="no">
          Pourquoi signales-tu {label} ?
        </Text>
        {REPORT_REASON_ORDER.map((value) => (
          <ReasonOption
            key={value}
            reason={value}
            selected={reason === value}
            onSelect={() => {
              setReason(value)
              setReasonError(null)
            }}
          />
        ))}
        {reasonError ? (
          <Text variant="meta" tone="danger" accessibilityRole="alert">
            {reasonError}
          </Text>
        ) : null}
      </View>

      <TextArea
        label="Détails"
        optional
        hint="Ce qui pose problème, le contexte… N’ajoute pas d’informations personnelles."
        value={details}
        onChangeText={setDetails}
        maxLength={LIMITS.reportDetails}
        placeholder="Ex. il me demande de payer pour obtenir l’entretien"
        minLines={3}
        testID="report-details"
      />

      {error ? (
        <View style={[styles.error, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert">
          <Text variant="bodyStrong" tone="danger">
            {error}
          </Text>
        </View>
      ) : null}

      <Text variant="meta">En signalant, tu déclares de bonne foi que ton signalement est exact.</Text>

      <View style={styles.buttons}>
        <Button
          label="Envoyer le signalement"
          loadingLabel="Envoi…"
          variant="danger"
          icon={Flag}
          block
          loading={sending}
          onPress={() => void submit()}
          testID="report-submit"
        />
        <Button label="Annuler" variant="ghost" block disabled={sending} onPress={onClose} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  form: { gap: space[5] },
  intro: { gap: space[2] },
  reasons: { gap: space[2] },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space[3],
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[3] + 2,
    paddingVertical: space[2] + 2,
    borderRadius: radii.field,
  },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optionText: { flex: 1, gap: 2 },
  error: { borderRadius: radii.field, paddingHorizontal: space[3] + 2, paddingVertical: space[2] + 2 },
  buttons: { gap: space[2] },
  done: { alignItems: 'center', gap: space[3], paddingVertical: space[6] },
  doneIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  center: { alignSelf: 'center' },
})
