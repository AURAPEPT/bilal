'use client'

import { useId, useState, useTransition, type FormEvent } from 'react'
import { CheckCircle2, Flag } from 'lucide-react'
import { Button, Dialog, Field, IconButton, Textarea, useToast } from '@/components/ui'
import { LIMITS, MIN_SIGNUP_AGE } from '@/config/policy'
import { Constants, type Enums } from '@/lib/database.types'
import { reportContent } from '@/lib/actions/reports'
import { humanizeError } from '@/lib/errors'
import { cn } from '@/lib/cn'

/*
 * Signalement d'un contenu (propriétaire : agent FIL ; importé par tous les agents).
 *   <ReportButton targetType="message" targetId={message.id} targetLabel="ce message" />
 */

export type ReportTargetType = Enums<'report_target'> // post | comment | message | profile | offer | community
export type ReportReason = Enums<'report_reason'>

/** Libellés et aides des raisons (enum report_reason). */
export const REPORT_REASONS: Record<ReportReason, { label: string; hint: string }> = {
  spam: { label: 'Spam ou pub', hint: 'Messages répétés, pub non sollicitée, liens douteux' },
  arnaque: { label: 'Arnaque ou fausse offre', hint: 'Demande d’argent, de codes bancaires, offre trop belle pour être vraie' },
  harcelement: { label: 'Harcèlement ou intimidation', hint: 'Insultes, menaces, acharnement contre une personne' },
  haine: { label: 'Haine ou discrimination', hint: 'Propos racistes, sexistes, homophobes, validistes…' },
  contenu_choquant: { label: 'Contenu choquant', hint: 'Violence, contenu sexuel, contenu dangereux' },
  moins_de_15_ans: {
    label: `Personne de moins de ${MIN_SIGNUP_AGE} ans`,
    hint: `Ce compte semble appartenir à quelqu’un de moins de ${MIN_SIGNUP_AGE} ans`,
  },
  terrorisme: {
    label: 'Terrorisme ou apologie du terrorisme',
    hint: 'Appel à la violence, propagande ou soutien à un attentat',
  },
  abus_sexuel_mineur: {
    label: 'Abus sexuel sur mineur',
    hint: 'Contenu sexuel impliquant un·e mineur·e. Ne le partage pas et n’en fais pas de capture',
  },
  vie_privee: {
    label: 'Atteinte à la vie privée',
    hint: 'Photo intime, adresse, numéro ou infos perso publiées sans accord',
  },
  usurpation: { label: 'Usurpation d’identité', hint: 'Quelqu’un se fait passer pour une autre personne' },
  autre: { label: 'Autre chose', hint: 'Explique-nous en quelques mots ci-dessous' },
}

/** Ce qui est signalé, pour les titres (« Signaler ce post »). */
const TARGET_NOUNS: Record<ReportTargetType, string> = {
  post: 'ce post',
  comment: 'ce commentaire',
  message: 'ce message',
  profile: 'ce profil',
  offer: 'cette offre',
  community: 'ce groupe',
}

export type ReportDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  targetType: ReportTargetType
  targetId: string
  /** Désignation lisible, ex. « le post de Lina ». Défaut : « ce post », « ce message »… */
  targetLabel?: string
  /** Raison présélectionnée (ex. « arnaque » depuis l'encart sécurité d'une offre). */
  defaultReason?: ReportReason
}

export function ReportDialog({ open, onOpenChange, targetType, targetId, targetLabel, defaultReason }: ReportDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Signaler ${TARGET_NOUNS[targetType]}`}
      description="Ton signalement est anonyme : la personne concernée ne saura pas que c’est toi."
      size="md"
    >
      {open ? (
        <ReportForm
          // Remonté à chaque ouverture : formulaire vierge.
          key={`${targetType}:${targetId}`}
          targetType={targetType}
          targetId={targetId}
          targetLabel={targetLabel ?? TARGET_NOUNS[targetType]}
          defaultReason={defaultReason}
          onDone={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  )
}

function ReportForm({
  targetType,
  targetId,
  targetLabel,
  defaultReason,
  onDone,
}: {
  targetType: ReportTargetType
  targetId: string
  targetLabel: string
  defaultReason?: ReportReason
  onDone: () => void
}) {
  const toast = useToast()
  const id = useId()
  const [reason, setReason] = useState<ReportReason | null>(defaultReason ?? null)
  const [details, setDetails] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [pending, startTransition] = useTransition()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reason) {
      setReasonError('Choisis la raison qui correspond le mieux.')
      document.getElementById(`${id}-reason-${Constants.public.Enums.report_reason[0]}`)?.focus()
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        const result = await reportContent({ targetType, targetId, reason, details: details.trim() || undefined })
        if (!result.ok) {
          setError(result.error)
          return
        }
        setSent(true)
        toast.success('Signalement envoyé', 'Merci, l’équipe de modération va regarder.')
      } catch (e) {
        setError(humanizeError(e))
      }
    })
  }

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center" role="status">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success">
          <CheckCircle2 className="size-7" aria-hidden="true" />
        </span>
        <p className="text-lg font-bold">Merci, l’équipe de modération va regarder.</p>
        <p className="text-sm text-muted">
          Tu seras prévenu·e de la décision. Si tu te sens en danger, n’hésite pas à bloquer la personne.
        </p>
        <Button variant="secondary" onClick={onDone} data-autofocus>
          Fermer
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <fieldset
        className="flex flex-col gap-2"
        aria-describedby={reasonError ? `${id}-reason-error` : undefined}
        aria-invalid={reasonError ? true : undefined}
      >
        <legend className="mb-2 text-[0.9375rem] font-bold">
          Pourquoi signales-tu {targetLabel} ?
        </legend>
        {Constants.public.Enums.report_reason.map((value) => {
          const checked = reason === value
          return (
            <label
              key={value}
              htmlFor={`${id}-reason-${value}`}
              className={cn(
                'flex min-h-11 cursor-pointer items-start gap-3 rounded-field border px-3.5 py-2.5 transition-colors',
                checked ? 'border-ink bg-surface-2' : 'border-line hover:border-line-strong hover:bg-surface-2',
              )}
            >
              <input
                id={`${id}-reason-${value}`}
                type="radio"
                name={`${id}-reason`}
                value={value}
                checked={checked}
                onChange={() => {
                  setReason(value)
                  setReasonError(null)
                }}
                className="mt-1 size-4 shrink-0 accent-accent"
              />
              <span className="flex flex-col">
                <span className="font-semibold">{REPORT_REASONS[value].label}</span>
                <span className="text-sm text-muted">{REPORT_REASONS[value].hint}</span>
              </span>
            </label>
          )
        })}
        {reasonError ? (
          <p id={`${id}-reason-error`} className="text-sm font-semibold text-danger" role="alert">
            {reasonError}
          </p>
        ) : null}
      </fieldset>

      <Field
        label="Détails"
        optional
        hint="Ce qui pose problème, le contexte… N’ajoute pas d’informations personnelles."
      >
        <Textarea
          name="details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={LIMITS.reportDetails}
          showCount
          rows={3}
          placeholder="Ex. il me demande de payer pour obtenir l’entretien"
        />
      </Field>

      {error ? (
        <p className="rounded-field bg-danger-soft px-3.5 py-2.5 text-sm font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-muted">En signalant, tu déclares de bonne foi que ton signalement est exact.</p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Annuler
        </Button>
        <Button type="submit" variant="danger" icon={Flag} loading={pending} loadingText="Envoi…">
          Envoyer le signalement
        </Button>
      </div>
    </form>
  )
}

export type ReportButtonProps = {
  targetType: ReportTargetType
  targetId: string
  targetLabel?: string
  /** icon (défaut) : bouton rond drapeau ; text : bouton « Signaler ». */
  variant?: 'icon' | 'text'
  /** Raison présélectionnée. */
  defaultReason?: ReportReason
  /** Texte du bouton (variante text). Défaut : « Signaler ». */
  children?: string
  className?: string
}

/** Bouton « Signaler » qui ouvre ReportDialog. */
export function ReportButton({
  targetType,
  targetId,
  targetLabel,
  variant = 'icon',
  defaultReason,
  children,
  className,
}: ReportButtonProps) {
  const [open, setOpen] = useState(false)
  const label = `Signaler ${targetLabel ?? TARGET_NOUNS[targetType]}`
  return (
    <>
      {variant === 'icon' ? (
        <IconButton icon={Flag} label={label} size="sm" onClick={() => setOpen(true)} className={className} />
      ) : (
        <Button variant="ghost" size="sm" icon={Flag} onClick={() => setOpen(true)} className={className}>
          {children ?? 'Signaler'}
        </Button>
      )}
      <ReportDialog
        open={open}
        onOpenChange={setOpen}
        targetType={targetType}
        targetId={targetId}
        targetLabel={targetLabel}
        defaultReason={defaultReason}
      />
    </>
  )
}
