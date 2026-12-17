'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { Button, Checkbox, Field, Input, Switch, useToast } from '@/components/ui'
import { setNoticeFollowUp, setTargetFollowUp } from '@/lib/actions/admin'
import type { ReportTarget } from '@/lib/moderation/labels'
import { DECISION_LIMITS } from '@/lib/moderation/statement'

type Initial = { authoritiesNotified: boolean; authoritiesNote: string | null; legalHold: boolean }

/** Transmission aux autorités + gel, après la décision (signalements d'une cible, ou notice). */
export function FollowUpEditor(
  props: ({ kind: 'target'; targetType: ReportTarget; targetId: string } | { kind: 'notice'; noticeId: string }) & { initial: Initial },
) {
  const toast = useToast()
  const [value, setValue] = useState(props.initial)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    startTransition(async () => {
      const payload = { authoritiesNotified: value.authoritiesNotified, authoritiesNote: value.authoritiesNote, legalHold: value.legalHold }
      const result =
        props.kind === 'target'
          ? await setTargetFollowUp({ targetType: props.targetType, targetId: props.targetId, ...payload })
          : await setNoticeFollowUp({ noticeId: props.noticeId, ...payload })
      if (result.ok) toast.success('Suivi légal enregistré')
      else setError(result.error)
    })
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Checkbox
        label="Transmis aux autorités (PHAROS / 17)"
        checked={value.authoritiesNotified}
        onChange={(event) => setValue({ ...value, authoritiesNotified: event.target.checked })}
      />
      {value.authoritiesNotified ? (
        <Field
          label="Note sur la transmission"
          hint={
            props.kind === 'target'
              ? 'Visible par les personnes qui ont signalé : une référence courte seulement.'
              : 'Référence courte (ex. « PHAROS, 12/05 »).'
          }
          optional
        >
          <Input
            value={value.authoritiesNote ?? ''}
            maxLength={DECISION_LIMITS.authoritiesNote}
            onChange={(event) => setValue({ ...value, authoritiesNote: event.target.value })}
          />
        </Field>
      ) : null}
      <Switch
        label={props.kind === 'target' ? 'Gel des signalements (procédure en cours)' : 'Gel de la notice (procédure en cours)'}
        checked={value.legalHold}
        onChange={(event) => setValue({ ...value, legalHold: event.target.checked })}
      />
      {error ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="sm" variant="secondary" loading={pending} loadingText="Enregistrement…" className="self-start">
        Enregistrer le suivi
      </Button>
    </form>
  )
}
