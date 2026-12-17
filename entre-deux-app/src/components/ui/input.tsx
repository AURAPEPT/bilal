import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { InputControl, type InputControlProps } from './input-control'

export type InputProps = Omit<InputControlProps, 'withIcon' | 'withTrailing'> & {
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
 * Utilisable depuis un composant serveur, icône comprise.
 * @example <Input type="search" icon={Search} pill placeholder="Rechercher un membre" aria-label="Rechercher un membre" />
 */
export function Input({ icon: Icon, trailing, containerClassName, ...props }: InputProps) {
  return (
    <div className={cn('relative flex items-center', containerClassName)}>
      {Icon ? <Icon aria-hidden="true" className="pointer-events-none absolute left-3.5 z-10 size-5 text-muted" /> : null}
      <InputControl withIcon={Boolean(Icon)} withTrailing={Boolean(trailing)} {...props} />
      {trailing ? <div className="absolute right-1 flex items-center">{trailing}</div> : null}
    </div>
  )
}
