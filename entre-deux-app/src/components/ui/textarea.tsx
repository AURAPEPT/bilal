'use client'

import { useId, useState, type ChangeEvent, type ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'
import { useField } from './field'
import { fieldControlClasses, joinIds } from './helpers'

export type TextareaProps = ComponentPropsWithRef<'textarea'> & {
  /** Affiche « 123 / 1000 » sous le champ (nécessite maxLength). */
  showCount?: boolean
  /** Grandit avec le contenu (CSS field-sizing, dégradation propre). Défaut : true. */
  autoGrow?: boolean
  invalid?: boolean
}

/**
 * Zone de texte, avec compteur de caractères optionnel.
 * @example <Textarea name="body" maxLength={1000} showCount placeholder="Raconte, demande, partage…" />
 */
export function Textarea({
  showCount = false,
  autoGrow = true,
  invalid,
  className,
  id,
  required,
  maxLength,
  value,
  defaultValue,
  onChange,
  'aria-describedby': ariaDescribedBy,
  ...props
}: TextareaProps) {
  const field = useField()
  const counterId = `${useId().replace(/:/g, '')}-compteur`
  const [typedLength, setTypedLength] = useState(() => String(defaultValue ?? '').length)
  const length = value !== undefined ? String(value).length : typedLength
  const isInvalid = invalid ?? field?.invalid ?? false
  const withCount = showCount && typeof maxLength === 'number'
  const ratio = withCount ? length / maxLength : 0

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    setTypedLength(event.target.value.length)
    onChange?.(event)
  }

  return (
    <div className="flex min-w-0 flex-col">
      <textarea
        id={id ?? field?.id}
        required={required ?? (field?.required || undefined)}
        aria-invalid={isInvalid || undefined}
        aria-describedby={joinIds(ariaDescribedBy, field?.describedBy, withCount && counterId)}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        onChange={handleChange}
        className={cn(
          fieldControlClasses,
          'min-h-28 resize-y px-4 py-3 leading-relaxed',
          autoGrow && 'field-sizing-content max-h-[22rem]',
          className,
        )}
        {...props}
      />
      {withCount ? (
        <p
          id={counterId}
          className={cn(
            'mt-1.5 self-end text-xs font-medium tabular-nums text-muted',
            ratio >= 0.9 && 'text-warning',
            ratio >= 1 && 'text-danger',
          )}
        >
          <span className="sr-only">Caractères utilisés : </span>
          {length} / {maxLength}
        </p>
      ) : null}
    </div>
  )
}
