'use client'

import { Page, PageHeader } from '@/components/shell'
import { RouteError } from '@/components/feed/route-states'

export default function PostError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page>
      <PageHeader title="Post" backHref="/fil" backLabel="Retour au fil" />
      <RouteError error={error} retry={retry} />
    </Page>
  )
}
