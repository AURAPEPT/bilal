'use client'

import { RouteError } from '@/components/feed/route-states'

export default function CommunityError({ error, retry }: { error: unknown; retry: () => void }) {
  return <RouteError error={error} retry={retry} backHref="/groupes" backLabel="Retour aux groupes" />
}
