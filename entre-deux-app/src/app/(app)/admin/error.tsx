'use client'

import { RouteError } from '@/components/feed/route-states'
import { Page } from '@/components/shell'

export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page width="wide">
      <RouteError error={error} retry={retry} backHref="/fil" backLabel="Retour au fil" />
    </Page>
  )
}
