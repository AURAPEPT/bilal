'use client'

import { createContext, use, useId, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { joinIds } from './helpers'

type FieldContextValue = {
  id: string
  describedBy: string | undefined
  invalid: boolean
  required: boolean
}

const FieldContext = createContext<FieldContextValue | null>(null)

/** Lu par Input / Textarea / Select pour se relier au label, à l'aide et à l'erreur. */
export function useField() {
  return use(FieldContext)
}

export type FieldProps = {
  label: ReactNode
  /** Aide sous le champ (format attendu, exemple…). */
  hint?: ReactNode
  /** Message d'erreur (une chaîne ou la 1re d'un tableau zod). Annoncé aux lecteurs d'écran. */
  error?: string | string[] | null
  /** Ajoute une étoile visuelle ; l'attribut `required` est posé sur le champ. */
  required?: boolean
  /** Ajoute « (facultatif) » après le label. */
  optional?: boolean
  /** Masque visuellement le label (il reste lu). */
  hideLabel?: boolean
  /** Élément aligné à droite du label (lien, compteur…). */
  labelAside?: ReactNode
  /** id imposé au champ (sinon généré). */
  id?: string
  className?: string
  children: ReactNode
}

/**
 * Enveloppe label + champ + aide + erreur, avec les liaisons ARIA automatiques.
 *
 * @example
 * <Field label="Pseudo" hint="3 à 20 caractères : a-z, 0-9, _" error={errors?.username} required>
 *   <Input name="username" autoComplete="username" />
 * </Field>
 */
export function Field({
  label,
  hint,
  error,
  required = false,
  optional = false,
  hideLabel = false,
  labelAside,
  id: idProp,
  className,
  children,
}: FieldProps) {
  const autoId = useId()
  const id = idProp ?? `champ-${autoId.replace(/:/g, '')}`
  const hintId = hint ? `${id}-aide` : undefined
  const errorId = `${id}-erreur`
  const errorText = (Array.isArray(error) ? error[0] : error) || undefined

  return (
    <FieldContext value={{ id, describedBy: joinIds(hintId, errorText && errorId), invalid: Boolean(errorText), required }}>
      <div className={cn('flex min-w-0 flex-col', className)}>
        <div className={cn('mb-1.5 flex items-baseline justify-between gap-3', hideLabel && !labelAside && 'mb-0')}>
          <label htmlFor={id} className={cn('text-sm font-semibold text-ink', hideLabel && 'sr-only')}>
            {label}
            {required ? (
              <span aria-hidden="true" className="ml-0.5 text-accent-text">
                *
              </span>
            ) : null}
            {optional ? <span className="ml-1 font-normal text-muted">(facultatif)</span> : null}
          </label>
          {labelAside}
        </div>
        {children}
        {hint ? (
          <p id={hintId} className="mt-1.5 text-sm text-muted">
            {hint}
          </p>
        ) : null}
        <p id={errorId} aria-live="polite" className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger empty:mt-0">
          {errorText ? (
            <>
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span>{errorText}</span>
            </>
          ) : null}
        </p>
      </div>
    </FieldContext>
  )
}
