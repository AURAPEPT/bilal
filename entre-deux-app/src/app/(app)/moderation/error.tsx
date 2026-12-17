'use client'

import { RouteError } from '@/components/feed/route-states'
import { Page, PageHeader } from '@/components/shell'

export default function ModerationError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page>
      <PageHeader title="Modération" />
      <RouteError error={error} retry={retry} />
    </Page>
  )
}
