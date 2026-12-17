'use client'

import { RouteError } from '@/components/feed/route-states'

export default function MessagesError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} backHref="/fil" backLabel="Retour au fil" />
}
