'use client'

import { useId, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { REPORT_REASONS } from '@/components/report/report-dialog'
import { Button, Checkbox, ConfirmDialog, Field, Input, Select, Switch, Textarea, useToast } from '@/components/ui'
import { Constants } from '@/lib/database.types'
import { decideNotice, decideReportGroup, type DecisionOutcome } from '@/lib/actions/admin'
import {
  describeSuspensionEnd,
  MAX_DATED_SUSPENSION_MS,
  PERMANENT_SUSPENSION_UNTIL,
  SUSPENSION_PRESETS,
  type SuspensionPreset,
} from '@/lib/moderation/dates'
import {
  AUTHORITIES_REMINDER_REASONS,
  GROUND_LABELS,
  noticeReasonToCategory,
  TARGET_NOUNS,
  type GroundType,
  type NoticeReason,
  type ReportReason,
  type ReportTarget,
} from '@/lib/moderation/labels'
import {
  buildStatement,
  DECISION_LIMITS,
  DISMISSAL_TEMPLATE,
  decisionTemplate,
  MEASURE_LABELS,
  measureRemoves,
  measureSuspends,
  noticeDecisionTemplate,
  NOTICE_OUTCOME_LABELS,
  PHAROS_URL,
  type DecisionMeasure,
  type NoticeOutcome,
  type StatementTarget,
} from '@/lib/moderation/statement'

/*
 * Formulaires de décision (signalements de membres, notices publiques).
 * L'exposé des motifs est généré depuis le modèle D3 (art. 17 DSA) à chaque choix, puis reste
 * modifiable ; une fois modifié à la main, il n'est plus écrasé (bouton « Régénérer »).
 * Tout est revalidé par la Server Action (garde is_moderator, zod, dates de suspension).
 */

export type DecisionTarget = StatementTarget & { id: string; username: string | null }
export type FollowUpValues = { authoritiesNotified: boolean; authoritiesNote: string | null; legalHold: boolean }

const REASON_OPTIONS = Constants.public.Enums.report_reason.map((value) => ({ value, label: REPORT_REASONS[value].label }))
const RESTRICTIVE: Exclude<DecisionMeasure, 'report_dismissed'>[] = ['warning', 'content_removed', 'account_suspended', 'removed_and_suspended']
const DURATION_LABELS: Partial<Record<SuspensionPreset, string>> = { '24h': '24 heures', '7d': '7 jours', '30d': '30 jours' }

function measureHint(measure: DecisionMeasure, type: ReportTarget): string {
  switch (measure) {
    case 'report_dismissed':
      return 'Le contenu reste en ligne. Seules les personnes qui ont signalé sont informées (message ci-dessous).'
    case 'warning':
      return 'La personne reçoit l’exposé des motifs, sans restriction.'
    case 'content_removed':
      return type === 'profile'
        ? 'Nom affiché, photo, bio, métier recherché et ville sont réinitialisés ; le compte reste.'
        : type === 'community'
          ? 'Le groupe et toutes ses publications sont supprimés, fichiers compris.'
          : 'Supprimé pour tout le monde, fichiers compris.'
    case 'account_suspended':
      return 'La personne ne peut plus publier, commenter ni écrire jusqu’à la date choisie.'
    case 'removed_and_suspended':
      return 'Retrait du contenu puis suspension du compte (deux décisions, même exposé).'
  }
}

/* -------------------------------------------------------------------------- */
/* État commun (mesure, fondement, suspension, exposé)                         */
/* -------------------------------------------------------------------------- */

type DecisionState = {
  measure: DecisionMeasure | ''
  reason: ReportReason
  templateKey: ReportReason | NoticeReason
  groundType: GroundType
  groundReference: string
  groundExplanation: string
  facts: string
  preset: SuspensionPreset
  customDate: string
  until: string | null
  untilError: string | null
  statement: string
  dirty: boolean
  stale: boolean
}

type Patch = Partial<Pick<DecisionState, 'measure' | 'reason' | 'groundType' | 'groundReference' | 'groundExplanation' | 'facts' | 'preset' | 'customDate'>>

function initialState(templateKey: ReportReason | NoticeReason, reason: ReportReason, measure: DecisionMeasure | ''): DecisionState {
  const template = decisionTemplate(templateKey)
  return {
    measure,
    reason,
    templateKey,
    groundType: template.ground,
    groundReference: template[template.ground].reference,
    groundExplanation: template[template.ground].explanation,
    facts: template.facts,
    preset: '7d',
    customDate: '',
    until: null,
    untilError: null,
    statement: '',
    dirty: false,
    stale: false,
  }
}

/** Fin de suspension (lit l'horloge : appelé uniquement depuis un gestionnaire d'événement). */
function computeUntil(preset: SuspensionPreset, customDate: string): { until: string | null; error: string | null } {
  if (preset === 'permanent') return { until: PERMANENT_SUSPENSION_UNTIL, error: null }
  const now = Date.now()
  if (preset === 'custom') {
    if (!customDate) return { until: null, error: 'Choisis la date de fin.' }
    const time = new Date(customDate).getTime()
    if (!Number.isFinite(time)) return { until: null, error: 'Date invalide.' }
    if (time <= now + 10 * 60_000) return { until: null, error: 'Choisis une date dans le futur.' }
    if (time > now + MAX_DATED_SUSPENSION_MS) return { until: null, error: 'Au-delà de 5 ans, choisis « Définitive ».' }
    return { until: new Date(time).toISOString(), error: null }
  }
  const ms = SUSPENSION_PRESETS.find((item) => item.value === preset)?.ms ?? 0
  return { until: new Date(now + ms).toISOString(), error: null }
}

function generatedStatement(state: DecisionState, target: DecisionTarget | null, contactEmail: string | null): string {
  if (!state.measure || !target) return ''
  if (state.measure === 'report_dismissed') return DISMISSAL_TEMPLATE
  if (measureSuspends(state.measure) && !state.until) return ''
  return buildStatement({
    measure: state.measure,
    suspendedUntil: state.until,
    durationLabel: DURATION_LABELS[state.preset] ?? null,
    target,
    facts: state.facts,
    origin: 'report',
    groundType: state.groundType,
    groundReference: state.groundReference,
    groundExplanation: state.groundExplanation,
    contactEmail,
  })
}

function useDecisionState(initial: () => DecisionState, target: DecisionTarget | null, contactEmail: string | null) {
  const [state, setState] = useState(initial)

  function update(patch: Patch) {
    const next: DecisionState = { ...state, ...patch }
    if (patch.reason !== undefined) next.templateKey = patch.reason
    if (patch.reason !== undefined) {
      const template = decisionTemplate(next.templateKey)
      next.groundType = template.ground
      next.groundReference = template[template.ground].reference
      next.groundExplanation = template[template.ground].explanation
      next.facts = template.facts
    } else if (patch.groundType !== undefined) {
      const template = decisionTemplate(next.templateKey)
      next.groundReference = template[next.groundType].reference
      next.groundExplanation = template[next.groundType].explanation
    }
    if (patch.measure !== undefined || patch.preset !== undefined || patch.customDate !== undefined) {
      if (next.measure && measureSuspends(next.measure)) {
        const result = computeUntil(next.preset, next.customDate)
        next.until = result.until
        next.untilError = result.error
      } else {
        next.until = null
        next.untilError = null
      }
    }
    // Passage classement ↔ mesure : le texte change de destinataire, on repart du modèle.
    const kindChanged = patch.measure !== undefined && (patch.measure === 'report_dismissed') !== (state.measure === 'report_dismissed')
    const generated = generatedStatement(next, target, contactEmail)
    if (!next.dirty || kindChanged || !state.measure) {
      next.statement = generated
      next.dirty = false
      next.stale = false
    } else {
      next.stale = true
    }
    setState(next)
  }

  function editStatement(value: string) {
    setState({ ...state, statement: value, dirty: true, stale: false })
  }

  /** Régénère (et recalcule la date de fin d'une suspension prédéfinie à partir de maintenant). */
  function regenerate(nextTarget: DecisionTarget | null = target) {
    const next: DecisionState = { ...state }
    if (next.measure && measureSuspends(next.measure)) {
      const result = computeUntil(next.preset, next.customDate)
      next.until = result.until
      next.untilError = result.error
    }
    next.statement = generatedStatement(next, nextTarget, contactEmail)
    next.dirty = false
    next.stale = false
    setState(next)
  }

  return { state, update, editStatement, regenerate }
}

function clientErrors(state: DecisionState): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!state.measure) errors.measure = 'Choisis une décision.'
  if (state.measure && state.measure !== 'report_dismissed' && !state.groundReference.trim()) {
    errors.groundReference = 'Indique le texte de loi ou la règle appliquée.'
  }
  if (state.measure && measureSuspends(state.measure) && (!state.until || state.untilError)) {
    errors.suspension = state.untilError ?? 'Choisis la durée de la suspension.'
  }
  if (!state.statement.trim()) errors.statement = 'L’exposé des motifs est obligatoire.'
  else if (state.statement.length > DECISION_LIMITS.statement) errors.statement = `${DECISION_LIMITS.statement} caractères maximum.`
  return errors
}

function outcomeDetails(outcome: DecisionOutcome): string | undefined {
  const parts: string[] = []
  if (outcome.files?.originalsKept) {
    parts.push('Preuves incomplètes (copie ou enregistrement impossible) : fichiers d’origine conservés, à traiter à la main.')
  } else if (outcome.files && outcome.files.failed > 0) {
    parts.push(`${outcome.files.failed} fichier(s) n’ont pas pu être supprimés du stockage : à vérifier.`)
  }
  if (outcome.files?.preserved) parts.push('Fichiers copiés dans les preuves avant suppression.')
  if (outcome.files?.evidenceRecorded === false) parts.push('La preuve n’a pas pu être enregistrée : signale-le à l’éditeur.')
  if (!outcome.followUpSaved) parts.push('Le suivi légal (autorités, gel) n’a pas été enregistré : reprends-le depuis l’historique.')
  return parts.length ? parts.join(' ') : undefined
}

/* -------------------------------------------------------------------------- */
/* Champs                                                                      */
/* -------------------------------------------------------------------------- */

function RadioCard({
  name,
  value,
  checked,
  onChange,
  disabled,
  title,
  hint,
}: {
  name: string
  value: string
  checked: boolean
  onChange: (value: string) => void
  disabled?: boolean
  title: ReactNode
  hint?: ReactNode
}) {
  return (
    <label
      className={`flex items-start gap-3 rounded-field border p-3 text-[0.9375rem] ${
        disabled ? 'cursor-not-allowed border-line opacity-55' : 'cursor-pointer border-line has-[:checked]:border-accent has-[:checked]:bg-accent-soft'
      }`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        className="mt-1 size-4 shrink-0 accent-[var(--color-accent)]"
      />
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold text-ink">{title}</span>
        {hint ? <span className="text-sm text-muted">{hint}</span> : null}
      </span>
    </label>
  )
}

function MeasurePicker({
  state,
  update,
  target,
  allowDismiss,
  hasPerson,
  error,
}: {
  state: DecisionState
  update: (patch: Patch) => void
  target: DecisionTarget
  allowDismiss: boolean
  hasPerson: boolean
  error?: string
}) {
  const name = useId()
  const options: DecisionMeasure[] = allowDismiss ? ['report_dismissed', ...RESTRICTIVE] : RESTRICTIVE
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-bold text-ink">Décision</legend>
      {options.map((value) => {
        const needsPerson = value !== 'report_dismissed' && value !== 'content_removed'
        const disabled = needsPerson && !hasPerson
        return (
          <RadioCard
            key={value}
            name={name}
            value={value}
            checked={state.measure === value}
            onChange={(next) => update({ measure: next as DecisionMeasure })}
            disabled={disabled}
            title={MEASURE_LABELS[value]}
            hint={disabled ? 'Impossible : le compte concerné n’existe plus.' : measureHint(value, target.type)}
          />
        )
      })}
      {error ? (
        <p className="text-sm font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

function GroundFields({ state, update, errors }: { state: DecisionState; update: (patch: Patch) => void; errors: Record<string, string> }) {
  const name = useId()
  return (
    <div className="flex flex-col gap-4">
      <Field label="Catégorie" hint="Sert aux statistiques et au rapport de transparence ; recharge les modèles ci-dessous.">
        <Select value={state.reason} onChange={(event) => update({ reason: event.target.value as ReportReason })} options={REASON_OPTIONS} />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-bold text-ink">Fondement</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(['terms', 'illegal'] as const).map((value) => (
            <RadioCard
              key={value}
              name={name}
              value={value}
              checked={state.groundType === value}
              onChange={(next) => update({ groundType: next as GroundType })}
              title={GROUND_LABELS[value]}
              hint={value === 'illegal' ? 'Texte de loi : à vérifier avant chaque décision.' : 'Article des règles de la communauté ou des CGU.'}
            />
          ))}
        </div>
      </fieldset>
      <Field label="Référence" hint="Ex. « Code pénal, art. 222-33-2-2 » ou « Règles de la communauté »." error={errors.groundReference} required>
        <Input
          value={state.groundReference}
          maxLength={DECISION_LIMITS.groundReference}
          onChange={(event) => update({ groundReference: event.target.value })}
        />
      </Field>
      <Field label="Explication du fondement" hint="Pourquoi ce texte s’applique, en une phrase." optional>
        <Input
          value={state.groundExplanation}
          maxLength={DECISION_LIMITS.explanation}
          onChange={(event) => update({ groundExplanation: event.target.value })}
        />
      </Field>
      <Field label="Faits constatés" hint="Ce qui a été constaté dans le contenu, sans jamais nommer qui l’a signalé." optional>
        <Textarea
          value={state.facts}
          maxLength={DECISION_LIMITS.facts}
          showCount
          rows={3}
          onChange={(event) => update({ facts: event.target.value })}
        />
      </Field>
    </div>
  )
}

function SuspensionFields({ state, update, error }: { state: DecisionState; update: (patch: Patch) => void; error?: string }) {
  const name = useId()
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-bold text-ink">Durée de la suspension</legend>
      <div className="flex flex-wrap gap-2">
        {SUSPENSION_PRESETS.map((preset) => (
          <label
            key={preset.value}
            className="tap-target cursor-pointer rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
          >
            <input
              type="radio"
              name={name}
              value={preset.value}
              checked={state.preset === preset.value}
              onChange={() => update({ preset: preset.value })}
              className="sr-only"
            />
            {preset.label}
          </label>
        ))}
      </div>
      {state.preset === 'custom' ? (
        <Field label="Fin de la suspension" error={error}>
          <Input type="datetime-local" value={state.customDate} onChange={(event) => update({ customDate: event.target.value })} />
        </Field>
      ) : error ? (
        <p className="text-sm font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {state.until ? <p className="text-sm text-muted">Suspension {describeSuspensionEnd(state.until)}.</p> : null}
    </fieldset>
  )
}

function StatementField({
  state,
  label,
  hint,
  error,
  onEdit,
  onRegenerate,
}: {
  state: DecisionState
  label: string
  hint: string
  error?: string
  onEdit: (value: string) => void
  onRegenerate: () => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <Field
        label={label}
        hint={hint}
        error={error}
        required
        labelAside={
          <Button type="button" size="sm" variant="ghost" icon={RotateCcw} onClick={onRegenerate}>
            Régénérer
          </Button>
        }
      >
        <Textarea
          value={state.statement}
          maxLength={DECISION_LIMITS.statement}
          showCount
          rows={10}
          onChange={(event) => onEdit(event.target.value)}
        />
      </Field>
      {state.stale ? (
        <p role="status" className="flex items-start gap-2 rounded-field bg-warning-soft px-3 py-2 text-sm text-ink">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          Tes choix ont changé depuis ta dernière modification de l’exposé : relis-le ou clique sur « Régénérer » (tes
          modifications seront remplacées).
        </p>
      ) : null}
    </div>
  )
}

function FollowUpFields({
  value,
  onChange,
  reminder,
  noteVisibleToReporters,
}: {
  value: FollowUpValues
  onChange: (value: FollowUpValues) => void
  reminder: boolean
  noteVisibleToReporters: boolean
}) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-card border border-line p-3">
      <legend className="px-1 text-sm font-bold text-ink">Suivi légal</legend>
      {reminder ? (
        <p className="rounded-field bg-danger-soft px-3 py-2 text-sm text-ink">
          Motif grave : signale aussi le contenu sur{' '}
          <a href={PHAROS_URL} className="link font-semibold" rel="noopener noreferrer" target="_blank">
            PHAROS
          </a>{' '}
          (ou appelle le 17 en cas de danger immédiat), puis coche la case ci-dessous. Ne télécharge pas le contenu.
        </p>
      ) : null}
      <Checkbox
        label="Transmis aux autorités (PHAROS / 17)"
        checked={value.authoritiesNotified}
        onChange={(event) => onChange({ ...value, authoritiesNotified: event.target.checked })}
      />
      {value.authoritiesNotified ? (
        <Field
          label="Note sur la transmission"
          hint={
            noteVisibleToReporters
              ? 'Visible par les personnes qui ont signalé : une référence courte seulement (ex. « PHAROS, 12/05 »).'
              : 'Référence courte (ex. « PHAROS, 12/05 »).'
          }
          optional
        >
          <Input
            value={value.authoritiesNote ?? ''}
            maxLength={DECISION_LIMITS.authoritiesNote}
            onChange={(event) => onChange({ ...value, authoritiesNote: event.target.value })}
          />
        </Field>
      ) : null}
      <Switch
        label="Gel (procédure en cours)"
        description="Conserve la décision, les signalements et une copie des fichiers au-delà des durées normales."
        checked={value.legalHold}
        onChange={(event) => onChange({ ...value, legalHold: event.target.checked })}
      />
    </fieldset>
  )
}

function confirmCopy(state: DecisionState, target: DecisionTarget): { title: string; description: string; label: string } | null {
  if (!state.measure || state.measure === 'report_dismissed' || state.measure === 'warning') return null
  const noun = TARGET_NOUNS[target.type]
  const until = describeSuspensionEnd(state.until)
  if (state.measure === 'content_removed') {
    return {
      title: `Retirer ${noun} ?`,
      description: 'Retrait immédiat pour tout le monde, fichiers compris. La personne reçoit l’exposé des motifs. Impossible de revenir en arrière.',
      label: 'Retirer',
    }
  }
  if (state.measure === 'account_suspended') {
    return { title: 'Suspendre ce compte ?', description: `Suspension ${until}. La personne reçoit l’exposé des motifs.`, label: 'Suspendre' }
  }
  return {
    title: `Retirer ${noun} et suspendre le compte ?`,
    description: `Retrait immédiat (fichiers compris) et suspension ${until}. Impossible de revenir en arrière sur le retrait.`,
    label: 'Retirer et suspendre',
  }
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-field bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
      {message}
    </p>
  )
}

/* -------------------------------------------------------------------------- */
/* Signalements de membres                                                     */
/* -------------------------------------------------------------------------- */

export function ReportDecisionForm({
  reportId,
  target,
  mainReason,
  hasPerson,
  contactEmail,
  followUp: initialFollowUp,
  grave,
}: {
  reportId: string
  target: DecisionTarget
  mainReason: ReportReason
  hasPerson: boolean
  contactEmail: string | null
  followUp: FollowUpValues
  grave: boolean
}) {
  const toast = useToast()
  const { state, update, editStatement, regenerate } = useDecisionState(() => initialState(mainReason, mainReason, ''), target, contactEmail)
  const [followUp, setFollowUp] = useState<FollowUpValues>(initialFollowUp)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const confirm = confirmCopy(state, target)

  async function submit(): Promise<boolean> {
    const found = clientErrors(state)
    setErrors(found)
    if (Object.keys(found).length > 0 || !state.measure) {
      setFormError(Object.values(found)[0] ?? null)
      return false
    }
    setFormError(null)
    const result = await decideReportGroup({
      targetType: target.type,
      targetId: target.id,
      reportId,
      measure: state.measure,
      reasonCategory: state.reason,
      groundType: state.measure === 'report_dismissed' ? 'terms' : state.groundType,
      groundReference: state.measure === 'report_dismissed' ? null : state.groundReference,
      statement: state.statement,
      suspendedUntil: state.until,
      authoritiesNotified: followUp.authoritiesNotified,
      authoritiesNote: followUp.authoritiesNote,
      legalHold: followUp.legalHold,
    })
    if (!result.ok) {
      setFormError(result.error)
      return false
    }
    toast.success('Décision enregistrée', outcomeDetails(result.data))
    return true
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = clientErrors(state)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setFormError(Object.values(found)[0] ?? null)
      return
    }
    if (confirm) {
      setConfirming(true)
      return
    }
    startTransition(async () => {
      await submit()
    })
  }

  const restrictive = state.measure !== '' && state.measure !== 'report_dismissed'

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <MeasurePicker state={state} update={update} target={target} allowDismiss hasPerson={hasPerson} error={errors.measure} />
      {restrictive ? <GroundFields state={state} update={update} errors={errors} /> : null}
      {state.measure && measureSuspends(state.measure) ? <SuspensionFields state={state} update={update} error={errors.suspension} /> : null}
      {state.measure ? (
        <StatementField
          state={state}
          label={restrictive ? 'Exposé des motifs (envoyé à la personne concernée)' : 'Message aux personnes qui ont signalé'}
          hint={
            restrictive
              ? 'Généré depuis le modèle ; relis-le et complète-le. Jamais l’identité de qui a signalé ni la tienne.'
              : 'Elles le voient dans « Mes signalements ». La personne signalée n’est pas prévenue.'
          }
          error={errors.statement}
          onEdit={editStatement}
          onRegenerate={() => regenerate()}
        />
      ) : null}
      <FollowUpFields value={followUp} onChange={setFollowUp} reminder={grave || AUTHORITIES_REMINDER_REASONS.has(state.reason)} noteVisibleToReporters />
      <FormError message={formError} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={state.measure && measureRemoves(state.measure) ? 'danger' : 'primary'} loading={pending} loadingText="Enregistrement…">
          Valider la décision
        </Button>
      </div>
      {confirm ? (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.label}
          onConfirm={submit}
        />
      ) : null}
    </form>
  )
}

/* -------------------------------------------------------------------------- */
/* Notices publiques                                                           */
/* -------------------------------------------------------------------------- */

export type NoticeCandidateOption = DecisionTarget & { label: string; hasPerson: boolean }

export function NoticeDecisionForm({
  noticeId,
  noticeReason,
  candidates,
  hasEmail,
  contactEmail,
  followUp: initialFollowUp,
}: {
  noticeId: string
  noticeReason: NoticeReason
  candidates: NoticeCandidateOption[]
  hasEmail: boolean
  contactEmail: string | null
  followUp: FollowUpValues
}) {
  const toast = useToast()
  const outcomeName = useId()
  const targetName = useId()
  const [outcome, setOutcome] = useState<NoticeOutcome | ''>('')
  const [selectedKey, setSelectedKey] = useState(candidates[0] ? `${candidates[0].type}:${candidates[0].id}` : '')
  const selected = candidates.find((candidate) => `${candidate.type}:${candidate.id}` === selectedKey) ?? null
  const { state, update, editStatement, regenerate } = useDecisionState(
    () => initialState(noticeReason, noticeReasonToCategory(noticeReason), ''),
    selected,
    contactEmail,
  )
  const [note, setNote] = useState('')
  const [noteDirty, setNoteDirty] = useState(false)
  const [followUp, setFollowUp] = useState<FollowUpValues>(initialFollowUp)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const confirm = outcome === 'measure' && selected ? confirmCopy(state, selected) : null

  function refreshNote(nextOutcome: NoticeOutcome | '', measure: DecisionMeasure | '', ground: GroundType) {
    if (noteDirty || !nextOutcome) return
    const restrictive = measure && measure !== 'report_dismissed' ? measure : undefined
    setNote(noticeDecisionTemplate(nextOutcome, restrictive, ground))
  }

  function onOutcome(value: NoticeOutcome) {
    setOutcome(value)
    refreshNote(value, state.measure, state.groundType)
  }

  function onUpdate(patch: Patch) {
    update(patch)
    const measure = patch.measure ?? state.measure
    const ground = patch.groundType ?? (patch.reason ? decisionTemplate(patch.reason).ground : state.groundType)
    refreshNote(outcome, measure, ground)
  }

  function onSelectTarget(key: string) {
    setSelectedKey(key)
    const next = candidates.find((candidate) => `${candidate.type}:${candidate.id}` === key) ?? null
    if (!state.dirty) regenerate(next)
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {}
    if (!outcome) found.outcome = 'Choisis une issue.'
    if (outcome === 'measure') {
      if (!selected) found.target = 'Choisis le contenu visé.'
      Object.assign(found, clientErrors(state))
    }
    if (!note.trim()) found.note = 'La réponse à la personne qui a signalé est obligatoire.'
    return found
  }

  async function submit(): Promise<boolean> {
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0 || !outcome) {
      setFormError(Object.values(found)[0] ?? null)
      return false
    }
    setFormError(null)
    const isMeasure = outcome === 'measure' && state.measure && state.measure !== 'report_dismissed'
    const result = await decideNotice({
      noticeId,
      outcome,
      targetType: isMeasure ? selected?.type : null,
      targetId: isMeasure ? selected?.id : null,
      measure: isMeasure ? (state.measure as Exclude<DecisionMeasure, 'report_dismissed'>) : null,
      reasonCategory: state.reason,
      groundType: state.groundType,
      groundReference: isMeasure ? state.groundReference : null,
      statement: isMeasure ? state.statement : null,
      suspendedUntil: isMeasure ? state.until : null,
      decisionNote: note,
      authoritiesNotified: followUp.authoritiesNotified,
      authoritiesNote: followUp.authoritiesNote,
      legalHold: followUp.legalHold,
    })
    if (!result.ok) {
      setFormError(result.error)
      return false
    }
    const emailText =
      result.data.email === 'sent'
        ? 'Décision envoyée par e-mail.'
        : result.data.email === 'failed'
          ? 'L’e-mail de décision n’a pas pu partir : renvoie-le depuis « E-mails à renvoyer ».'
          : undefined
    toast.success('Notice traitée', [emailText, outcomeDetails(result.data)].filter(Boolean).join(' ') || undefined)
    return true
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setFormError(Object.values(found)[0] ?? null)
      return
    }
    if (confirm) {
      setConfirming(true)
      return
    }
    startTransition(async () => {
      await submit()
    })
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-bold text-ink">Issue</legend>
        {(['measure', 'already_actioned', 'dismissed'] as const).map((value) => (
          <RadioCard
            key={value}
            name={outcomeName}
            value={value}
            checked={outcome === value}
            onChange={(next) => onOutcome(next as NoticeOutcome)}
            disabled={value === 'measure' && candidates.length === 0}
            title={NOTICE_OUTCOME_LABELS[value]}
            hint={value === 'measure' && candidates.length === 0 ? 'Aucun contenu en ligne à cette adresse.' : undefined}
          />
        ))}
        {errors.outcome ? (
          <p className="text-sm font-semibold text-danger" role="alert">
            {errors.outcome}
          </p>
        ) : null}
      </fieldset>

      {outcome === 'measure' ? (
        <>
          {candidates.length > 1 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-bold text-ink">Contenu visé</legend>
              {candidates.map((candidate) => {
                const key = `${candidate.type}:${candidate.id}`
                return (
                  <RadioCard
                    key={key}
                    name={targetName}
                    value={key}
                    checked={selectedKey === key}
                    onChange={onSelectTarget}
                    title={candidate.label}
                  />
                )
              })}
            </fieldset>
          ) : null}
          {selected ? (
            <>
              <MeasurePicker state={state} update={onUpdate} target={selected} allowDismiss={false} hasPerson={selected.hasPerson} error={errors.measure} />
              {state.measure ? <GroundFields state={state} update={onUpdate} errors={errors} /> : null}
              {state.measure && measureSuspends(state.measure) ? <SuspensionFields state={state} update={onUpdate} error={errors.suspension} /> : null}
              {state.measure ? (
                <StatementField
                  state={state}
                  label="Exposé des motifs (envoyé à la personne concernée)"
                  hint="Généré depuis le modèle ; relis-le et complète-le. Jamais l’identité de qui a signalé ni la tienne."
                  error={errors.statement}
                  onEdit={editStatement}
                  onRegenerate={() => regenerate(selected)}
                />
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      {outcome ? (
        <Field
          label="Réponse à la personne qui a signalé"
          hint={
            hasEmail
              ? 'Envoyée par e-mail avec les voies de recours (PHAROS, justice, Arcom).'
              : 'Pas d’e-mail laissé : la réponse est seulement enregistrée.'
          }
          error={errors.note}
          required
          labelAside={
            <Button
              type="button"
              size="sm"
              variant="ghost"
              icon={RotateCcw}
              onClick={() => {
                setNoteDirty(false)
                const restrictive = state.measure && state.measure !== 'report_dismissed' ? state.measure : undefined
                setNote(noticeDecisionTemplate(outcome, restrictive, state.groundType))
              }}
            >
              Régénérer
            </Button>
          }
        >
          <Textarea
            value={note}
            maxLength={DECISION_LIMITS.decisionNote}
            showCount
            rows={5}
            onChange={(event) => {
              setNote(event.target.value)
              setNoteDirty(true)
            }}
          />
        </Field>
      ) : null}

      <FollowUpFields
        value={followUp}
        onChange={setFollowUp}
        reminder={AUTHORITIES_REMINDER_REASONS.has(noticeReason)}
        noteVisibleToReporters={false}
      />
      <FormError message={formError} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant={outcome === 'measure' && state.measure && measureRemoves(state.measure) ? 'danger' : 'primary'}
          loading={pending}
          loadingText="Enregistrement…"
        >
          Valider la décision
        </Button>
      </div>
      {confirm ? (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.label}
          onConfirm={submit}
        />
      ) : null}
    </form>
  )
}
