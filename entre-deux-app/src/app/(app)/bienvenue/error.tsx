'use client'

import { RouteError } from '@/components/feed/route-states'

export default function BienvenueError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-10">
      <RouteError error={error} retry={retry} backHref="/" backLabel="Retour à l’accueil" />
    </div>
  )
}
