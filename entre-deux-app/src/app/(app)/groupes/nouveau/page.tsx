import { Suspense } from 'react'
import type { Metadata } from 'next'
import { Lock } from 'lucide-react'
import { CreateCommunityForm } from '@/components/communities/create-community-form'
import { Page, PageHeader } from '@/components/shell'
import { Card, EmptyState, Skeleton } from '@/components/ui'
import { requireProfile } from '@/lib/auth'
import { activeSuspension } from '@/lib/posts/suspension'

export const metadata: Metadata = { title: 'Créer un groupe' }

export default function NewGroupPage() {
  return (
    <Page>
      <PageHeader
        title="Créer un groupe"
        description="Un espace pour avancer avec des gens qui vivent la même chose que toi."
        backHref="/groupes"
      />
      <Suspense fallback={<FormSkeleton />}>
        <NewGroup />
      </Suspense>
    </Page>
  )
}

async function NewGroup() {
  const { profile } = await requireProfile()
  if (activeSuspension(profile.suspended_until)) {
    return (
      <EmptyState
        icon={Lock}
        title="Ton compte est suspendu"
        description="Tu peux toujours lire les groupes, mais pas en créer pour l’instant."
      />
    )
  }
  return (
    <Card padding="lg">
      <CreateCommunityForm />
    </Card>
  )
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-5 rounded-card border border-line p-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement…
      </p>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
