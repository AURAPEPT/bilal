'use client'

import { Page, PageHeader } from '@/components/shell'
import { RouteError } from '@/components/feed/route-states'

export default function FilError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page>
      <PageHeader title="Fil" />
      <RouteError error={error} retry={retry} backHref="/taff" backLabel="Voir les bons plans" />
    </Page>
  )
}
