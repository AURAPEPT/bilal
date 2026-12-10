import { Suspense } from 'react'
import Link from 'next/link'
import { BriefcaseBusiness, ShieldCheck } from 'lucide-react'
import { ContractBadge, EmptyState, Skeleton } from '@/components/ui'
import { RailSection, RightRail } from '@/components/shell'
import { getOffers } from '@/lib/offers/queries'
import { OFFER_SAFETY_NOTICE } from '@/lib/offers/rules'

/** Rail droit du fil (≥ 1280 px) : rien d'indispensable, uniquement des raccourcis. */
export function FeedRail() {
  return (
    <RightRail label="À côté du fil">
      <RailSection
        title="Derniers bons plans"
        action={
          <Link href="/taff" className="link text-sm">
            Tout voir
          </Link>
        }
      >
        <Suspense fallback={<RailOffersSkeleton />}>
          <LatestOffers />
        </Suspense>
      </RailSection>
      <RailSection title="Reste en sécurité">
        <ul className="flex flex-col gap-2.5 text-sm text-muted">
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            <span>{OFFER_SAFETY_NOTICE.text}</span>
          </li>
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            <span>Un message te met mal à l’aise ? Tu peux bloquer et signaler la personne depuis le menu « … ».</span>
          </li>
          <li className="flex gap-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            <span>
              Évite de publier ton adresse, ton numéro ou des photos de documents.{' '}
              <Link href="/regles" className="link">
                Règles de la communauté
              </Link>
            </span>
          </li>
        </ul>
      </RailSection>
    </RightRail>
  )
}

/** Trois offres récentes (données propres à l'utilisateur : RLS, blocages → jamais en cache partagé). */
async function LatestOffers() {
  let offers: Awaited<ReturnType<typeof getOffers>>['offers'] = []
  try {
    offers = (await getOffers({ limit: 3 })).offers
  } catch {
    return <p className="text-sm text-muted">Les bons plans ne sont pas disponibles pour l’instant.</p>
  }
  if (offers.length === 0) {
    return (
      <EmptyState
        icon={BriefcaseBusiness}
        tone="mint"
        size="sm"
        as="h3"
        title="Pas encore de bon plan"
        description="Tu as vu une offre sérieuse ? Partage-la avec les autres."
      />
    )
  }
  return (
    <ul className="flex flex-col gap-2">
      {offers.map((offer) => (
        <li key={offer.id}>
          <Link
            href={`/taff/${offer.id}`}
            className="flex flex-col gap-1 rounded-field px-2 py-2 transition-colors hover:bg-surface-2"
          >
            <span className="flex items-center gap-2">
              <ContractBadge contract={offer.contract} size="sm" />
              {offer.city ? <span className="truncate text-xs text-muted">{offer.city}</span> : null}
            </span>
            <span className="line-clamp-2 text-sm font-semibold">{offer.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function RailOffersSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-1.5 px-2">
          <Skeleton className="h-5 w-20 rounded-[0.6rem]" />
          <Skeleton className="h-3.5 w-full" />
        </div>
      ))}
    </div>
  )
}
