'use client'

import type { ComponentPropsWithRef } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useField } from './field'
import { fieldControlClasses, joinIds } from './helpers'

export type SelectOption = { value: string; label: string; disabled?: boolean }

export type SelectProps = ComponentPropsWithRef<'select'> & {
  /** Options simples (sinon passe des <option> en enfants). */
  options?: SelectOption[]
  /** Première option vide non sélectionnable, ex. « Choisis un contrat ». */
  placeholder?: string
  invalid?: boolean
  containerClassName?: string
}

/**
 * Liste déroulante native (meilleure accessibilité et ergonomie mobile).
 * @example <Select name="contract" placeholder="Type de contrat" options={CONTRACT_OPTIONS} />
 */
export function Select({
  options,
  placeholder,
  invalid,
  className,
  containerClassName,
  id,
  required,
  children,
  value,
  defaultValue,
  'aria-describedby': ariaDescribedBy,
  ...props
}: SelectProps) {
  const field = useField()
  const isInvalid = invalid ?? field?.invalid ?? false
  const resolvedDefault = value === undefined && defaultValue === undefined && placeholder ? '' : defaultValue
  return (
    <div className={cn('relative flex items-center', containerClassName)}>
      <select
        id={id ?? field?.id}
        required={required ?? (field?.required || undefined)}
        aria-invalid={isInvalid || undefined}
        aria-describedby={joinIds(ariaDescribedBy, field?.describedBy)}
        value={value}
        defaultValue={resolvedDefault}
        className={cn(fieldControlClasses, 'h-12 cursor-pointer appearance-none pl-4 pr-11', className)}
        {...props}
      >
        {placeholder ? (
          <option value="" disabled>
            {placeholder}
          </option>
        ) : null}
        {options?.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 size-5 text-muted" />
    </div>
  )
}
