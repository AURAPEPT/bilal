'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { Unlock } from 'lucide-react'
import { Button, Dialog, Field, Textarea, useToast } from '@/components/ui'
import { liftSuspension } from '@/lib/actions/admin'
import { DECISION_LIMITS } from '@/lib/moderation/statement'

/** Levée d'une suspension (réexamen) : décision « suspension_lifted » avec un motif. */
export function LiftSuspensionButton({ userId, username }: { userId: string; username: string }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const formId = `lift-${userId}`

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reason.trim()) {
      setError('Indique le motif de la levée.')
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await liftSuspension({ userId, reason })
      if (result.ok) {
        toast.success('Suspension levée', `@${username} est prévenu·e.`)
        setOpen(false)
        setReason('')
      } else {
        setError(result.error)
      }
    })
  }

  return (
    <>
      <Button size="sm" variant="secondary" icon={Unlock} onClick={() => setOpen(true)}>
        Lever
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Lever la suspension de @${username} ?`}
        description="La personne peut de nouveau publier immédiatement et reçoit le motif ci-dessous."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" form={formId} loading={pending} loadingText="Enregistrement…">
              Lever la suspension
            </Button>
          </>
        }
      >
        <form id={formId} onSubmit={onSubmit} noValidate>
          <Field label="Motif" hint="Ex. réexamen à sa demande : la suspension n’est plus justifiée." error={error} required>
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={DECISION_LIMITS.explanation} showCount rows={3} />
          </Field>
        </form>
      </Dialog>
    </>
  )
}
