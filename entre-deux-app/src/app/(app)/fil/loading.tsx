import { Page, PageHeader } from '@/components/shell'
import { FeedSkeleton } from '@/components/feed/feed-skeleton'

export default function FilLoading() {
  return (
    <Page>
      <PageHeader title="Fil" description="Les astuces, questions et bons moments de la communauté" />
      <FeedSkeleton />
    </Page>
  )
}
