import { Page } from '@/components/shell'
import { PostDetailSkeleton } from '@/components/feed/feed-skeleton'

export default function PostLoading() {
  return (
    <Page>
      <PostDetailSkeleton />
    </Page>
  )
}
