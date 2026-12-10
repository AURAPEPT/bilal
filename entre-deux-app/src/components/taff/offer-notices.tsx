import Link from 'next/link'
import { Scale, ShieldAlert } from 'lucide-react'
import { ReportButton } from '@/components/report/report-dialog'
import { OFFER_RULES_LINK, OFFER_RULES_NOTICE, OFFER_SAFETY_NOTICE } from '@/lib/offers/rules'
import { cn } from '@/lib/cn'

/** Encart sécurité anti-arnaque (/taff et détail d'une offre, avec bouton Signaler). */
export function OfferSafetyNotice({ offerId, className }: { offerId?: string; className?: string }) {
  return (
    <aside
      aria-label="Conseils de sécurité"
      className={cn('flex gap-3 rounded-card border border-line bg-warning-soft px-4 py-3.5', className)}
    >
      <ShieldAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-ink">{OFFER_SAFETY_NOTICE.title}</p>
        <p className="mt-1 text-sm text-ink">{OFFER_SAFETY_NOTICE.text}</p>
        {offerId ? (
          <ReportButton
            targetType="offer"
            targetId={offerId}
            targetLabel="cette offre"
            defaultReason="arnaque"
            variant="text"
            className="-ml-3 mt-1"
          >
            Signaler l’offre
          </ReportButton>
        ) : null}
      </div>
    </aside>
  )
}

/** Encart permanent au-dessus du formulaire d'offre (+ lien vers les règles des CGU). */
export function OfferRulesNotice({ className }: { className?: string }) {
  return (
    <aside aria-label="Règles des offres" className={cn('flex gap-3 rounded-card border border-line bg-surface-2 px-4 py-3.5', className)}>
      <Scale className="mt-0.5 size-5 shrink-0 text-accent-text" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-ink">{OFFER_RULES_NOTICE}</p>
        <Link href={OFFER_RULES_LINK.href} className="link mt-1 inline-block">
          {OFFER_RULES_LINK.label}
        </Link>
      </div>
    </aside>
  )
}
