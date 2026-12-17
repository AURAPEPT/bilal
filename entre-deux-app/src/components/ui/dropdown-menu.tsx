import { Ellipsis, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'
import { iconButtonIconClass } from './icon-button'
import { DropdownMenuClient, type DropdownMenuClientItem } from './dropdown-menu-client'

export type DropdownMenuItem =
  | {
      label: string
      icon?: LucideIcon
      /** Action au clic (le menu se ferme d'abord, le focus revient au bouton). Composant client uniquement. */
      onSelect?: () => void
      /** Ou lien interne. */
      href?: string
      tone?: 'default' | 'danger'
      disabled?: boolean
      separator?: undefined
    }
  | { separator: true }

export type DropdownMenuProps = {
  /** Nom accessible du déclencheur, ex. « Options du post ». */
  label: string
  items: DropdownMenuItem[]
  /** Icône du déclencheur (défaut : ⋯). */
  icon?: LucideIcon
  /** Texte visible : le déclencheur devient un bouton texte + chevron. */
  triggerText?: string
  triggerVariant?: 'ghost' | 'secondary'
  triggerSize?: 'sm' | 'md'
  /** Alignement du menu sur le déclencheur. */
  align?: 'start' | 'end'
  className?: string
}

/**
 * Menu d'actions accessible (bouton ⋯ → role="menu"). Flèches haut/bas,
 * Début/Fin, Échap et clic à l'extérieur pour fermer.
 * Avec des `onSelect`, utilise-le depuis un composant client ('use client') ;
 * avec seulement des liens (`href`), il marche aussi depuis un composant serveur.
 *
 * @example
 * <DropdownMenu label="Options du post" items={[
 *   { label: 'Copier le lien', icon: Link2, onSelect: copy },
 *   { separator: true },
 *   { label: 'Signaler', icon: Flag, onSelect: () => setReportOpen(true) },
 *   { label: 'Supprimer', icon: Trash2, tone: 'danger', onSelect: () => setConfirmOpen(true) },
 * ]} />
 */
export function DropdownMenu({ items, icon: TriggerIcon = Ellipsis, triggerSize = 'sm', ...props }: DropdownMenuProps) {
  const clientItems: DropdownMenuClientItem[] = items.map((item) => {
    if (item.separator) return item
    const { icon: Icon, ...rest } = item
    return {
      ...rest,
      iconNode: Icon ? <Icon aria-hidden="true" className={cn('size-5 shrink-0', item.tone === 'danger' ? 'text-danger' : 'text-muted')} /> : null,
    }
  })
  return (
    <DropdownMenuClient
      {...props}
      items={clientItems}
      triggerSize={triggerSize}
      triggerIconNode={<TriggerIcon aria-hidden="true" className={iconButtonIconClass(triggerSize)} />}
    />
  )
}
