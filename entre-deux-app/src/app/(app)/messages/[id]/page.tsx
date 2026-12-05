import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Page } from '@/components/shell'
import { ConversationSkeleton } from '@/components/messages/conversation-skeleton'
import { ConversationView } from '@/components/messages/conversation-view'
import { requireProfile } from '@/lib/auth'
import { getConversation, getMessages, isUuid } from '@/lib/messages/queries'
import { MESSAGES_PAGE_SIZE } from '@/lib/messages/types'
import { activeSuspension } from '@/lib/posts/suspension'
import { listFriends } from '@/lib/profiles/queries'

// Titre générique : le nom des correspondant·es ne finit pas dans l'historique du navigateur.
export const metadata: Metadata = { title: 'Messages' }

type Params = Promise<{ id: string }>

export default function ConversationPage({ params }: { params: Params }) {
  return (
    <Page immersive width="full">
      <Suspense fallback={<ConversationSkeleton />}>
        <Conversation params={params} />
      </Suspense>
    </Page>
  )
}

async function Conversation({ params }: { params: Params }) {
  const [{ id }, { user, profile }] = await Promise.all([params, requireProfile()])
  if (!isUuid(id)) notFound()

  // RLS : null si la conversation n'existe pas OU si l'on n'en est pas membre.
  const conversation = await getConversation(id)
  if (!conversation) notFound()

  const [page, friends] = await Promise.all([
    getMessages(conversation.id, { limit: MESSAGES_PAGE_SIZE }),
    conversation.is_group ? listFriends(user.id) : Promise.resolve([]),
  ])

  return (
    <ConversationView
      key={conversation.id}
      conversation={conversation}
      initialMessages={page.messages}
      initialHasMore={page.hasMore}
      viewerId={user.id}
      friends={friends}
      suspended={activeSuspension(profile.suspended_until) !== null}
    />
  )
}
