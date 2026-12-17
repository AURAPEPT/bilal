'use client'

import { useTransition } from 'react'
import { Mail } from 'lucide-react'
import { Button, useToast } from '@/components/ui'
import { resendNoticeAcknowledgement, resendNoticeDecision } from '@/lib/actions/admin'

/** Renvoi d'un e-mail de notice (accusé de réception ou décision) dont l'envoi avait échoué. */
export function ResendEmailButton({ noticeId, kind }: { noticeId: string; kind: 'acknowledgement' | 'decision' }) {
  const toast = useToast()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={Mail}
      loading={pending}
      loadingText="Envoi…"
      onClick={() =>
        startTransition(async () => {
          const result = kind === 'acknowledgement' ? await resendNoticeAcknowledgement(noticeId) : await resendNoticeDecision(noticeId)
          if (result.ok) toast.success(kind === 'acknowledgement' ? 'Accusé de réception envoyé' : 'Décision envoyée')
          else toast.error('E-mail non envoyé', result.error)
        })
      }
    >
      {kind === 'acknowledgement' ? 'Renvoyer l’accusé' : 'Renvoyer la décision'}
    </Button>
  )
}
