'use client'

import { useEffect } from 'react'
import { CloudOff, RotateCcw } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { isNetworkError, NETWORK_ERROR_MESSAGE } from '@/lib/errors'

/**
 * Contenu des error.tsx du fil, des posts et des bons plans : message humain (jamais le
 * détail technique) + « Réessayer » (retry() relit les données du segment).
 */
export function RouteError({
  error,
  retry,
  backHref = '/fil',
  backLabel = 'Retour au fil',
}: {
  error: unknown
  retry: () => void
  backHref?: string
  backLabel?: string
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  const offline = isNetworkError(error)
  return (
    <div className="py-10" role="alert">
      <EmptyState
        icon={CloudOff}
        tone="sky"
        title="Ça n’a pas marché"
        description={offline ? NETWORK_ERROR_MESSAGE : 'Vérifie ta connexion et réessaie dans un instant.'}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button icon={RotateCcw} onClick={() => retry()}>
              Réessayer
            </Button>
            <Button variant="ghost" href={backHref}>
              {backLabel}
            </Button>
          </div>
        }
      />
    </div>
  )
}
