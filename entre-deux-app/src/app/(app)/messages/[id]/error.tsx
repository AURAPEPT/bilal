'use client'

import { RouteError } from '@/components/feed/route-states'

export default function ConversationError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="px-4 py-6 md:px-6">
      <RouteError error={error} retry={retry} backHref="/messages" backLabel="Retour aux messages" />
    </div>
  )
}
