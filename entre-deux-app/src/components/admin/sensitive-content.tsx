'use client'

import { useState, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui'

/*
 * Contenu signalé, flouté par défaut : rien n'est lisible ni atteignable au clavier (inert)
 * tant que le modérateur n'a pas cliqué sur « Afficher ». Les copies sont du texte brut.
 */
export function SensitiveContent({
  children,
  label = 'Contenu signalé',
  grave = false,
}: {
  children: ReactNode
  label?: string
  /** Motif grave : avertissement renforcé avant affichage. */
  grave?: boolean
}) {
  const [shown, setShown] = useState(false)

  return (
    <div className="relative">
      <div
        inert={!shown}
        aria-hidden={!shown}
        className={shown ? undefined : 'pointer-events-none max-h-48 select-none overflow-hidden blur-md saturate-50'}
      >
        {children}
      </div>
      {shown ? (
        <Button size="sm" variant="ghost" icon={EyeOff} onClick={() => setShown(false)} className="mt-2">
          Masquer
        </Button>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-card bg-surface/70 p-4 text-center">
          <p className="text-sm font-semibold text-ink">
            {grave ? 'Contenu potentiellement très choquant. ' : ''}
            {label} masqué.
          </p>
          <Button size="sm" variant="secondary" icon={Eye} onClick={() => setShown(true)}>
            Afficher
          </Button>
        </div>
      )}
    </div>
  )
}
