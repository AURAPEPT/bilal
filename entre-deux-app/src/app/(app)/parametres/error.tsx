'use client'

import { Page, PageHeader } from '@/components/shell'
import { RouteError } from '@/components/feed/route-states'

export default function ParametresError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page width="wide">
      <PageHeader title="Paramètres" />
      <RouteError error={error} retry={retry} />
    </Page>
  )
}
