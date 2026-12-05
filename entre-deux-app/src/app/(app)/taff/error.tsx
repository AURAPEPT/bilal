'use client'

import { Page, PageHeader } from '@/components/shell'
import { RouteError } from '@/components/feed/route-states'

export default function TaffError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page>
      <PageHeader title="Bons plans taff" />
      <RouteError error={error} retry={retry} />
    </Page>
  )
}
