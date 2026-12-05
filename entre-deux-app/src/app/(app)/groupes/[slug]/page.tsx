import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Lock, MessagesSquare, UserPlus } from 'lucide-react'
import { CommunityContentSkeleton } from '@/components/communities/community-skeletons'
import { PrivateCommunityGate } from '@/components/communities/private-gate'
import { PostComposer } from '@/components/post/post-composer'
import { PostList } from '@/components/post/post-list'
import { EmptyState } from '@/components/ui'
import { requireProfile } from '@/lib/auth'
import { getCommunityBySlug } from '@/lib/communities/queries'
import { canViewCommunity } from '@/lib/communities/types'
import { getPosts } from '@/lib/posts/queries'
import { activeSuspension } from '@/lib/posts/suspension'

export const metadata: Metadata = { title: 'Groupe' }

type Params = Promise<{ slug: string }>

export default function CommunityFeedPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<CommunityContentSkeleton />}>
      <CommunityFeed params={params} />
    </Suspense>
  )
}

async function CommunityFeed({ params }: { params: Params }) {
  const [{ slug }, { user, profile }] = await Promise.all([params, requireProfile()])
  const community = await getCommunityBySlug(slug)
  if (!community) notFound()
  if (!canViewCommunity(community)) return <PrivateCommunityGate community={community} />

  const { posts, nextCursor } = await getPosts({ communityId: community.id })
  const member = community.my_status === 'active'
  const suspended = activeSuspension(profile.suspended_until) !== null

  return (
    <div className="flex flex-col gap-4">
      {member ? (
        suspended ? (
          <p className="flex items-center gap-2 rounded-card bg-surface-2 px-4 py-3 text-sm text-muted">
            <Lock aria-hidden="true" className="size-4 shrink-0" />
            Ton compte est suspendu : tu peux lire le groupe, mais plus y publier pour l’instant.
          </p>
        ) : (
          <PostComposer communityId={community.id} />
        )
      ) : (
        <p className="flex items-center gap-2 rounded-card bg-surface-2 px-4 py-3 text-sm text-muted">
          <UserPlus aria-hidden="true" className="size-4 shrink-0" />
          Rejoins le groupe pour publier et répondre aux posts.
        </p>
      )}
      <PostList
        initial={posts}
        nextCursor={nextCursor}
        viewerId={user.id}
        source={{ communityId: community.id }}
        label={`Posts du groupe ${community.name}`}
        empty={
          <EmptyState
            icon={MessagesSquare}
            tone="mint"
            title="Pas encore de post dans ce groupe"
            description={
              member
                ? 'Une question, une astuce, une victoire : lance la discussion.'
                : 'Rejoins le groupe et lance la première discussion.'
            }
          />
        }
      />
    </div>
  )
}
