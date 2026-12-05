'use client'

import { RouteError } from '@/components/feed/route-states'

export default function GroupesError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto w-full max-w-feed px-4 py-6 md:px-6">
      <RouteError error={error} retry={retry} backHref="/groupes" backLabel="Retour aux groupes" />
    </div>
  )
}
