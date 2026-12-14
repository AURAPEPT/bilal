'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { PartyPopper, UsersRound } from 'lucide-react'
import { useToast } from '@/components/ui'
import { setParticipation } from '@/lib/actions/participants'
import { humanizeError } from '@/lib/errors'
import { canJoinOuting, participantCountLabel, participationButtonLabel, type PostView } from '@/lib/posts/types'
import { cn } from '@/lib/cn'

/**
 * Sorties : compteur de participants et bouton « Je viens » / « J’y vais ✓ » (migration 9).
 * Mise à jour optimiste comme le like : état local, envoi de l’état voulu (idempotent), retour
 * arrière si erreur. Sur la page du post (`detail`), la liste des participants est relue.
 * L’auteur voit le compteur, sans bouton (« Tu organises »).
 */
export function OutingBar({ post, detail = false }: { post: PostView; detail?: boolean }) {
  const router = useRouter()
  const toast = useToast()
  const [participating, setParticipating] = useState(post.is_participating)
  const [count, setCount] = useState(post.participant_count)
  const seq = useRef(0)
  const [, startTransition] = useTransition()
  const canJoin = canJoinOuting(post)

  function toggle() {
    const next = !participating
    const previous = { participating, count }
    const mine = ++seq.current
    setParticipating(next)
    setCount((n) => Math.max(0, n + (next ? 1 : -1)))
    startTransition(async () => {
      let message: string | null = null
      try {
        const result = await setParticipation(post.id, next)
        if (!result.ok) message = result.error
        else if (mine === seq.current && result.data.participantCount !== null) setCount(result.data.participantCount)
      } catch (error) {
        message = humanizeError(error)
      }
      // Seul le dernier clic compte : un ancien échec ne doit pas écraser un clic plus récent.
      if (mine !== seq.current) return
      if (message) {
        setParticipating(previous.participating)
        setCount(previous.count)
        toast.error(next ? 'Participation non enregistrée' : 'Désinscription non enregistrée', message)
        return
      }
      if (detail) router.refresh()
    })
  }

  return (
    <div
      className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-2xl bg-surface-2 px-3 py-2 sm:mx-5"
      data-testid="outing-bar"
    >
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
        <UsersRound aria-hidden="true" className="size-5 text-muted" />
        <span data-testid="outing-count">{participantCountLabel(count)}</span>
      </p>
      {canJoin ? (
        <button
          type="button"
          onClick={toggle}
          aria-pressed={participating}
          aria-label={participationButtonLabel(participating, count)}
          className={cn(
            'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            participating
              ? 'bg-accent/12 text-accent-text hover:bg-accent/20'
              : 'bg-accent text-accent-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.16)] hover:bg-accent-hover',
          )}
        >
          {participating ? 'J’y vais ✓' : 'Je viens'}
        </button>
      ) : post.is_mine ? (
        <span className="inline-flex items-center gap-1.5 text-sm text-muted">
          <PartyPopper aria-hidden="true" className="size-4" />
          Tu organises
        </span>
      ) : null}
    </div>
  )
}
