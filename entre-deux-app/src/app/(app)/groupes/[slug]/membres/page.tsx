import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CommunityContentSkeleton } from '@/components/communities/community-skeletons'
import { MemberList } from '@/components/communities/member-list'
import { MembersOnlyGate, PrivateCommunityGate } from '@/components/communities/private-gate'
import { requireProfile } from '@/lib/auth'
import { getCommunityBySlug, listCommunityMembers } from '@/lib/communities/queries'
import { canManageCommunity, canViewCommunity } from '@/lib/communities/types'

export const metadata: Metadata = { title: 'Membres du groupe' }

type Params = Promise<{ slug: string }>

export default function CommunityMembersPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CommunityContentSkeleton />}>
      <Members params={params} />
    </Suspense>
  )
}

async function Members({ params }: { params: Params }) {
  const [{ slug }, { user }] = await Promise.all([params, requireProfile()])
  const community = await getCommunityBySlug(slug)
  if (!community) notFound()
  if (!canViewCommunity(community)) return <PrivateCommunityGate community={community} />
  // La liste des membres n'est lisible que par les membres actifs (RLS).
  if (community.my_status !== 'active') return <MembersOnlyGate />

  const manages = canManageCommunity(community)
  const [members, requests] = await Promise.all([
    listCommunityMembers(community.id, { status: 'active' }),
    manages ? listCommunityMembers(community.id, { status: 'pending' }) : Promise.resolve(null),
  ])

  return (
    <MemberList
      communityId={community.id}
      communityName={community.name}
      viewerId={user.id}
      viewerRole={community.my_role}
      initialMembers={members}
      initialRequests={requests}
    />
  )
}
