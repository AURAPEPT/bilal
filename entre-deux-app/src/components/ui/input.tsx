'use client'

import type { ComponentPropsWithRef, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useField } from './field'
import { fieldControlClasses, joinIds } from './helpers'

export type InputProps = Omit<ComponentPropsWithRef<'input'>, 'size'> & {
  /** Icône lucide à gauche (recherche, @…). */
  icon?: LucideIcon
  /** Élément à droite dans le champ (ex. <IconButton size="sm" …/>). */
  trailing?: ReactNode
  /** Force l'état invalide (sinon déduit de <Field error>). */
  invalid?: boolean
  /** Variante arrondie « pilule » (barres de recherche). */
  pill?: boolean
  containerClassName?: string
}

/**
 * Champ texte. Se relie tout seul au <Field> parent (id, aide, erreur).
 * @example <Input type="search" icon={Search} pill placeholder="Rechercher un membre" aria-label="Rechercher un membre" />
 */
export function Input({
  icon: Icon,
  trailing,
  invalid,
  pill = false,
  className,
  containerClassName,
  id,
  required,
  'aria-describedby': ariaDescribedBy,
  ...props
}: InputProps) {
  const field = useField()
  const isInvalid = invalid ?? field?.invalid ?? false
  return (
    <div className={cn('relative flex items-center', containerClassName)}>
      {Icon ? <Icon className="pointer-events-none absolute left-3.5 size-5 text-muted" /> : null}
      <input
        id={id ?? field?.id}
        required={required ?? (field?.required || undefined)}
        aria-invalid={isInvalid || undefined}
        aria-describedby={joinIds(ariaDescribedBy, field?.describedBy)}
        className={cn(
          fieldControlClasses,
          'h-12 px-4',
          pill && 'rounded-full',
          Icon && 'pl-11',
          trailing ? 'pr-12' : null,
          '[&::-webkit-search-cancel-button]:appearance-none',
          className,
        )}
        {...props}
      />
      {trailing ? <div className="absolute right-1 flex items-center">{trailing}</div> : null}
    </div>
  )
}
