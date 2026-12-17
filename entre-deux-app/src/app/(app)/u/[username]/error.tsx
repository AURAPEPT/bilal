'use client'

import { Page } from '@/components/shell'
import { RouteError } from '@/components/feed/route-states'

export default function ProfileError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Page>
      <h1 className="sr-only">Profil</h1>
      <RouteError error={error} retry={retry} />
    </Page>
  )
}
