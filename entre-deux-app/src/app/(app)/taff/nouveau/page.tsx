import { Suspense } from 'react'
import type { Metadata } from 'next'
import { Skeleton } from '@/components/ui'
import { Page, PageHeader } from '@/components/shell'
import { OfferForm } from '@/components/taff/offer-form'
import { OfferRulesNotice, OfferSafetyNotice } from '@/components/taff/offer-notices'
import { requireProfile } from '@/lib/auth'
import { activeSuspension } from '@/lib/posts/suspension'

export const metadata: Metadata = { title: 'Publier un bon plan' }

export default function NewOfferPage() {
  return (
    <Page>
      <PageHeader
        title="Publier un bon plan"
        description="Une offre sérieuse repérée près de chez toi ? Partage-la avec la communauté."
        backHref="/taff"
        backLabel="Retour aux bons plans"
      />
      <div className="flex flex-col gap-5">
        <OfferRulesNotice />
        <Suspense fallback={<FormSkeleton />}>
          <NewOffer />
        </Suspense>
        <OfferSafetyNotice />
      </div>
    </Page>
  )
}

async function NewOffer() {
  const { profile } = await requireProfile()
  if (activeSuspension(profile.suspended_until)) {
    return (
      <p className="rounded-card border border-line bg-warning-soft px-4 py-3 text-sm font-semibold text-warning" role="status">
        Ton compte est suspendu : tu ne peux pas publier d’offre pour l’instant. Tu peux toujours lire la décision dans
        l’espace Modération.
      </p>
    )
  }
  return (
    <div className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-6">
      <OfferForm />
    </div>
  )
}

function FormSkeleton() {
  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-6" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement du formulaire…
      </p>
      <div className="flex flex-col gap-5" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-11 w-full rounded-field" />
          </div>
        ))}
      </div>
    </div>
  )
}
