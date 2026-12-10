import { Suspense, type ReactNode } from 'react'
import {
  ConversationList,
  ConversationListError,
  ConversationListSkeleton,
} from '@/components/messages/conversation-list'
import { requireProfile } from '@/lib/auth'
import { listConversations } from '@/lib/messages/queries'
import { CONVERSATIONS_PAGE_SIZE } from '@/lib/messages/types'
import { listFriends } from '@/lib/profiles/queries'

/*
 * Messagerie (propriétaire : agent MESSAGES).
 * - ≥ 1024 px : deux volets (liste des conversations | conversation ouverte).
 * - Mobile : la liste (/messages) OU la conversation (/messages/[id], plein écran).
 * La liste vit dans le layout : elle reste montée (et abonnée au temps réel) quand on
 * passe d'une conversation à l'autre.
 */
export default function MessagesLayout({ children }: { children: ReactNode }) {
  return (
    <div className="group/messages lg:grid lg:h-shell lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]">
      <div className="min-w-0 lg:border-r lg:border-line">
        <Suspense fallback={<ConversationListSkeleton />}>
          <ConversationsPane />
        </Suspense>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

async function ConversationsPane() {
  const { user } = await requireProfile()
  let data: Awaited<ReturnType<typeof loadPane>>
  try {
    data = await loadPane(user.id)
  } catch {
    return <ConversationListError />
  }
  return (
    <ConversationList
      initial={data.list.conversations}
      initialHasMore={data.list.hasMore}
      viewerId={user.id}
      friends={data.friends}
    />
  )
}

async function loadPane(userId: string) {
  const [list, friends] = await Promise.all([listConversations({ limit: CONVERSATIONS_PAGE_SIZE }), listFriends(userId)])
  return { list, friends }
}
