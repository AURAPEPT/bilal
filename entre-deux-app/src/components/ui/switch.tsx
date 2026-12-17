'use client'

import { useId, type ComponentPropsWithRef, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type SwitchProps = Omit<ComponentPropsWithRef<'input'>, 'type' | 'size' | 'role'> & {
  label: ReactNode
  description?: ReactNode
  className?: string
}

/**
 * Interrupteur on/off (case à cocher native avec role="switch" : fonctionne
 * dans un <form>, Espace pour basculer). Toute la ligne est cliquable.
 * @example <Switch name="private" label="Groupe privé" description="Les demandes d'adhésion doivent être validées." />
 */
export function Switch({ label, description, className, id, ...props }: SwitchProps) {
  const autoId = useId().replace(/:/g, '')
  const inputId = id ?? `interrupteur-${autoId}`
  return (
    <label htmlFor={inputId} className={cn('flex min-h-11 cursor-pointer items-center justify-between gap-4', className)}>
      <span className="flex min-w-0 flex-col">
        <span id={`${inputId}-label`} className="font-medium text-ink">
          {label}
        </span>
        {description ? (
          <span id={`${inputId}-desc`} className="text-sm text-muted">
            {description}
          </span>
        ) : null}
      </span>
      <span className="relative inline-flex h-7 w-12 shrink-0">
        <input
          type="checkbox"
          role="switch"
          id={inputId}
          aria-labelledby={`${inputId}-label`}
          aria-describedby={description ? `${inputId}-desc` : undefined}
          className={cn(
            'peer absolute inset-0 cursor-pointer appearance-none rounded-full border border-line-strong bg-surface-3 transition-colors',
            'checked:border-accent checked:bg-accent disabled:cursor-not-allowed disabled:opacity-50',
          )}
          {...props}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1 top-1 size-5 rounded-full bg-ink shadow-sm transition-transform duration-200 ease-spring peer-checked:translate-x-5 peer-checked:bg-accent-ink"
        />
      </span>
    </label>
  )
}
