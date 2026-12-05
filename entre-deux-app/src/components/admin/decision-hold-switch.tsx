'use client'

import { useState, useTransition } from 'react'
import { Switch, useToast } from '@/components/ui'
import { setDecisionLegalHold } from '@/lib/actions/admin'

/** Gel d'une décision du journal (seule colonne modifiable de moderation_actions). */
export function DecisionHoldSwitch({ actionId, initial }: { actionId: string; initial: boolean }) {
  const toast = useToast()
  const [checked, setChecked] = useState(initial)
  const [pending, startTransition] = useTransition()

  return (
    <Switch
      label="Gel de la décision"
      description="Conservée au-delà des durées normales (procédure en cours)."
      checked={checked}
      disabled={pending}
      onChange={(event) => {
        const next = event.target.checked
        setChecked(next)
        startTransition(async () => {
          const result = await setDecisionLegalHold({ actionId, legalHold: next })
          if (!result.ok) {
            setChecked(!next)
            toast.error('Gel non enregistré', result.error)
          }
        })
      }}
    />
  )
}
