'use client'

import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'
import { useField } from './field'
import { fieldControlClasses, joinIds } from './helpers'

export type InputControlProps = Omit<ComponentPropsWithRef<'input'>, 'size'> & {
  invalid?: boolean
  pill?: boolean
  withIcon?: boolean
  withTrailing?: boolean
}

/** Partie client de <Input> : se relie au <Field> parent (id, aide, erreur). @internal */
export function InputControl({
  invalid,
  pill = false,
  withIcon = false,
  withTrailing = false,
  className,
  id,
  required,
  'aria-describedby': ariaDescribedBy,
  ...props
}: InputControlProps) {
  const field = useField()
  const isInvalid = invalid ?? field?.invalid ?? false
  return (
    <input
      id={id ?? field?.id}
      required={required ?? (field?.required || undefined)}
      aria-invalid={isInvalid || undefined}
      aria-describedby={joinIds(ariaDescribedBy, field?.describedBy)}
      className={cn(
        fieldControlClasses,
        'h-12 px-4',
        pill && 'rounded-full',
        withIcon && 'pl-11',
        withTrailing && 'pr-12',
        '[&::-webkit-search-cancel-button]:appearance-none',
        className,
      )}
      {...props}
    />
  )
}
