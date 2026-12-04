'use client'

import { useId, type ComponentPropsWithRef, type ReactNode } from 'react'
import { Check, CircleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { joinIds } from './helpers'

export type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type' | 'size'> & {
  label: ReactNode
  description?: ReactNode
  /** Message d'erreur (ex. « Coche cette case pour continuer »). */
  error?: string | null
  className?: string
}

/**
 * Case à cocher avec son label (toute la ligne est cliquable).
 * @example <Checkbox name="terms" required label={<>J'accepte les <Link className="link" href="/cgu">CGU</Link></>} />
 */
export function Checkbox({ label, description, error, className, id, 'aria-describedby': ariaDescribedBy, ...props }: CheckboxProps) {
  const autoId = useId().replace(/:/g, '')
  const inputId = id ?? `case-${autoId}`
  const descId = description ? `${inputId}-desc` : undefined
  const errorId = `${inputId}-erreur`
  return (
    <div className={cn('flex flex-col', className)}>
      <div className="flex items-start gap-3">
        <span className="relative flex size-11 shrink-0 items-center justify-center -m-2.5">
          <input
            type="checkbox"
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={joinIds(ariaDescribedBy, descId, error && errorId)}
            className={cn(
              'peer size-6 cursor-pointer appearance-none rounded-[0.45rem] border-2 border-line-strong bg-surface transition-colors',
              'hover:border-muted checked:border-accent checked:bg-accent aria-invalid:border-danger',
              'disabled:cursor-not-allowed disabled:opacity-50',
            )}
            {...props}
          />
          <Check
            strokeWidth={3.5}
            className="pointer-events-none absolute size-4 text-accent-ink opacity-0 transition-opacity peer-checked:opacity-100"
          />
        </span>
        <div className="min-w-0 pt-px">
          <label htmlFor={inputId} className="cursor-pointer font-medium leading-6 text-ink">
            {label}
          </label>
          {description ? (
            <p id={descId} className="text-sm text-muted">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      <p id={errorId} aria-live="polite" className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger empty:mt-0">
        {error ? (
          <>
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </>
        ) : null}
      </p>
    </div>
  )
}
