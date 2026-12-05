'use client'

import { Page, PageHeader } from '@/components/shell'
import { RouteError } from '@/components/feed/route-states'

export default function NotificationsError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page>
      <PageHeader title="Notifications" />
      <RouteError error={error} retry={retry} />
    </Page>
  )
}
