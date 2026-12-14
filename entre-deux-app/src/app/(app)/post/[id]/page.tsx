import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Page, PageHeader } from '@/components/shell'
import { PostDetailSkeleton } from '@/components/feed/feed-skeleton'
import { CommentSection } from '@/components/post/comment-section'
import { ParticipantList } from '@/components/post/participant-list'
import { PostCard } from '@/components/post/post-card'
import { requireProfile } from '@/lib/auth'
import { getComments, getParticipants, getPost } from '@/lib/posts/queries'

export const metadata: Metadata = { title: 'Post' }

type Params = Promise<{ id: string }>

export default function PostPage({ params }: { params: Params }) {
  return (
    <Page>
      <Suspense fallback={<PostDetailSkeleton />}>
        <PostDetail params={params} />
      </Suspense>
    </Page>
  )
}

async function PostDetail({ params }: { params: Params }) {
  const { user } = await requireProfile()
  const { id } = await params
  const post = await getPost(id)
  if (!post) notFound()

  const isOuting = post.category === 'sortie'
  const [{ comments, nextCursor }, participants] = await Promise.all([
    getComments(post.id, { postIsMine: post.is_mine }),
    isOuting ? getParticipants(post.id) : Promise.resolve([]),
  ])
  const name = post.author?.display_name ?? 'Compte supprimé'

  return (
    <>
      <PageHeader title={`Post de ${name}`} backHref="/fil" backLabel="Retour au fil" />
      <div className="flex flex-col gap-6">
        <PostCard post={post} viewerId={user.id} showCommunity detail />
        {isOuting ? <ParticipantList participants={participants} total={post.participant_count} isMine={post.is_mine} /> : null}
        <CommentSection postId={post.id} initial={comments} nextCursor={nextCursor} total={post.comment_count} />
      </div>
    </>
  )
}
