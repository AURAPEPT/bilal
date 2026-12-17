'use client'

import { useId, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Building2, CalendarClock, ExternalLink, Flag, Hand, MapPin, Phone, Trash2, Wallet } from 'lucide-react'
import {
  Button,
  Card,
  ConfirmDialog,
  ContractBadge,
  DropdownMenu,
  formatShortDate,
  useToast,
  type DropdownMenuItem,
} from '@/components/ui'
import { deleteOffer, setOfferInterest } from '@/lib/actions/offers'
import { humanizeError } from '@/lib/errors'
import { offerEmployerLabel, offerExpiryText } from '@/lib/offers/rules'
import type { OfferView } from '@/lib/offers/types'
import { cn } from '@/lib/cn'
import { RichText } from '@/components/post/rich-text'
import { ReportDialog } from '@/components/report/report-dialog'

export type OfferCardProps = {
  offer: OfferView
  /** Appelé après suppression (la liste retire la carte). Sans lui sur le détail : retour à /taff. */
  onRemoved?: (offerId: string) => void
  /** Page de détail : description complète, titre sans lien. */
  detail?: boolean
}

const DAY = 24 * 60 * 60 * 1000

function interestLabel(count: number): string {
  return count === 0 ? 'Personne pour l’instant' : count === 1 ? '1 personne intéressée' : `${count} personnes intéressées`
}

export function OfferCard({ offer, onRemoved, detail = false }: OfferCardProps) {
  const router = useRouter()
  const toast = useToast()
  const titleId = useId()
  const [interested, setInterested] = useState(offer.interested_by_me)
  const [count, setCount] = useState(offer.interest_count)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [announce, setAnnounce] = useState('')
  const [removed, setRemoved] = useState(false)
  const [expanded, setExpanded] = useState(detail)
  const [, startTransition] = useTransition()
  const seq = useRef(0)

  // Calculé une fois au montage (pas d'horloge lue pendant le rendu).
  const [expiresSoon] = useState(() => new Date(offer.expires_at).getTime() - Date.now() < 3 * DAY)

  function toggleInterest() {
    const next = !interested
    const previous = { interested, count }
    const current = ++seq.current
    setInterested(next)
    setCount((n) => Math.max(0, n + (next ? 1 : -1)))
    setAnnounce(next ? 'Intérêt enregistré : la personne qui a publié l’offre le verra.' : 'Intérêt retiré.')
    startTransition(async () => {
      let message: string | null = null
      try {
        const result = await setOfferInterest(offer.id, next)
        if (!result.ok) message = result.error
      } catch (error) {
        message = humanizeError(error)
      }
      if (message && current === seq.current) {
        setInterested(previous.interested)
        setCount(previous.count)
        setAnnounce('')
        toast.error('Ça n’a pas marché', message)
      }
    })
  }

  const items: DropdownMenuItem[] = offer.is_mine
    ? [{ label: 'Supprimer l’offre', icon: Trash2, tone: 'danger', onSelect: () => setConfirmDelete(true) }]
    : [{ label: 'Signaler l’offre', icon: Flag, onSelect: () => setReportOpen(true) }]

  if (removed) return null

  const description = offer.description ?? ''
  const employer = offerEmployerLabel(offer.company, offer.contract)
  const isLong = description.length > 280 || description.split('\n').length > 5

  return (
    <Card as="article" padding="none" className="animate-rise-in" aria-labelledby={titleId}>
      <div className="flex items-start gap-3 px-4 pt-4 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <ContractBadge contract={offer.contract} size="sm" />
            {offer.is_mine ? (
              <span className="text-xs font-bold uppercase tracking-[0.14em] text-accent-text">Ton offre</span>
            ) : null}
          </div>
          <h2 id={titleId} className="mt-2 text-lg font-bold leading-snug [overflow-wrap:anywhere]">
            {detail ? (
              offer.title
            ) : (
              <Link href={`/taff/${offer.id}`} className="hover:underline">
                {offer.title}
              </Link>
            )}
          </h2>
          <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            {employer ? (
              <li className="flex items-center gap-1.5">
                <Building2 className="size-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">{offer.contract === 'interim' ? 'Agence d’intérim : ' : 'Employeur : '}</span>
                {employer}
              </li>
            ) : null}
            {offer.city ? (
              <li className="flex items-center gap-1.5">
                <MapPin className="size-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">Ville : </span>
                {offer.city}
              </li>
            ) : null}
            {offer.salary ? (
              <li className="flex items-center gap-1.5 font-semibold text-ink">
                <Wallet className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="sr-only">Salaire : </span>
                {offer.salary}
              </li>
            ) : null}
          </ul>
        </div>
        <DropdownMenu label={`Options de l’offre ${offer.title}`} items={items} align="end" />
      </div>

      {description ? (
        <div className="px-4 pt-3 sm:px-5">
          <RichText
            text={description}
            className={cn('text-[0.9375rem] leading-relaxed', !expanded && isLong && 'line-clamp-5')}
          />
          {!expanded && isLong ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="tap-target mt-1 text-sm font-bold text-accent-text hover:underline"
            >
              Lire la suite
            </button>
          ) : null}
        </div>
      ) : null}

      {offer.contact ? (
        <p className="mx-4 mt-3 flex items-start gap-2 rounded-field bg-surface-2 px-3 py-2 text-sm sm:mx-5">
          <Phone className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="font-semibold">Comment postuler : </span>
            {offer.contact}
          </span>
        </p>
      ) : null}

      <div className="flex flex-col gap-1 px-4 pt-3 text-sm text-muted sm:px-5">
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
          <span>
            Publiée le <time dateTime={offer.created_at}>{formatShortDate(new Date(offer.created_at))}</time>
          </span>
          {offer.author ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                par{' '}
                <Link href={`/u/${offer.author.username}`} className="font-semibold text-ink hover:underline">
                  {offer.author.display_name}
                </Link>
              </span>
            </>
          ) : null}
        </p>
        <p className={cn(expiresSoon && 'font-semibold text-warning')}>
          {offerExpiryText(formatShortDate(new Date(offer.expires_at)))}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
        {offer.is_mine ? (
          <p className="text-sm font-semibold tabular-nums text-muted">{interestLabel(count)}</p>
        ) : (
          <>
            <Button
              variant={interested ? 'secondary' : 'soft'}
              size="sm"
              icon={Hand}
              aria-pressed={interested}
              onClick={toggleInterest}
            >
              {interested ? 'Intéressé·e' : 'Je suis intéressé·e'}
            </Button>
            <span className="text-sm tabular-nums text-muted">{interestLabel(count)}</span>
          </>
        )}
        {offer.url && offer.url_domain ? (
          <a
            href={offer.url}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-accent-text hover:bg-accent-soft"
          >
            Voir sur {offer.url_domain}
            <ExternalLink className="size-4" aria-hidden="true" />
            <span className="sr-only"> (site externe, nouvel onglet)</span>
          </a>
        ) : null}
      </div>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      {offer.is_mine ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Supprimer cette offre ?"
          description="Elle disparaîtra des bons plans pour tout le monde. Impossible de revenir en arrière."
          confirmLabel="Supprimer l’offre"
          cancelLabel="Garder l’offre"
          tone="danger"
          onConfirm={async () => {
            const result = await deleteOffer(offer.id)
            if (!result.ok) {
              toast.error('Suppression impossible', result.error)
              return false
            }
            toast.success('Offre supprimée')
            if (onRemoved) onRemoved(offer.id)
            else if (detail) router.replace('/taff')
            else setRemoved(true)
          }}
        />
      ) : (
        <ReportDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          targetType="offer"
          targetId={offer.id}
          targetLabel="cette offre"
        />
      )}
    </Card>
  )
}
