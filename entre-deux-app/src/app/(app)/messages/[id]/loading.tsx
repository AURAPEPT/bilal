import { Page } from '@/components/shell'
import { ConversationSkeleton } from '@/components/messages/conversation-skeleton'

export default function ConversationLoading() {
  return (
    <Page immersive width="full">
      <ConversationSkeleton />
    </Page>
  )
}
