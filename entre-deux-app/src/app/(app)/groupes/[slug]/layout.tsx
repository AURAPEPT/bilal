import { Suspense, type ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { CommunityHeader } from '@/components/communities/community-header'
import { CommunityPageSkeleton } from '@/components/communities/community-skeletons'
import { Page } from '@/components/shell'
import { requireProfile } from '@/lib/auth'
import { countPendingRequests, getCommunityBySlug } from '@/lib/communities/queries'
import { canManageCommunity } from '@/lib/communities/types'

type Params = Promise<{ slug: string }>

/** Page d'un groupe : en-tête commun (actions, onglets Fil / Membres / À propos). */
export default function CommunityLayout({ children, params }: { children: ReactNode; params: Params }) {
  return (
    <Page>
      <Suspense fallback={<CommunityPageSkeleton />}>
        <CommunityFrame params={params}>{children}</CommunityFrame>
      </Suspense>
    </Page>
  )
}

async function CommunityFrame({ params, children }: { params: Params; children: ReactNode }) {
  const [{ slug }] = await Promise.all([params, requireProfile()])
  const community = await getCommunityBySlug(slug)
  if (!community) notFound()
  const pendingCount = canManageCommunity(community) ? await countPendingRequests(community.id) : 0
  return (
    <>
      <CommunityHeader community={community} pendingCount={pendingCount} />
      <div className="pt-5">{children}</div>
    </>
  )
}
