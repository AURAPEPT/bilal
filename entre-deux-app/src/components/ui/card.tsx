import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

const variants = {
  /** Carte standard (posts, offres, blocs du rail). */
  default: 'border border-line bg-surface shadow-card',
  /** Bloc en retrait, sans ombre (encarts d'info, sous-sections). */
  muted: 'bg-surface-2',
  /** Simple contour. */
  outline: 'border border-line',
  /** Mise en avant « sticker » : contour épais + ombre dure. À doser. */
  sticker: 'border-2 border-ink bg-surface shadow-sticker',
  /** Fond corail (appel à l'action). */
  accent: 'bg-accent text-accent-ink',
} as const

const paddings = { none: '', sm: 'p-3', md: 'p-4 sm:p-5', lg: 'p-6 sm:p-8' } as const

export type CardProps = HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'article' | 'section' | 'aside' | 'li'
  variant?: keyof typeof variants
  padding?: keyof typeof paddings
  /** Style de survol (la carte contient un lien principal). */
  interactive?: boolean
}

/**
 * Conteneur arrondi (rounded-card = 24 px).
 * @example <Card as="article" padding="md">…</Card>
 */
export function Card({ as: Tag = 'div', variant = 'default', padding = 'md', interactive = false, className, ...props }: CardProps) {
  return (
    <Tag
      className={cn(
        'relative min-w-0 rounded-card',
        variants[variant],
        paddings[padding],
        interactive && 'transition-[border-color,background-color] duration-150 hover:border-line-strong',
        className,
      )}
      {...props}
    />
  )
}

export type CardHeaderProps = {
  title: ReactNode
  description?: ReactNode
  /** Action à droite (lien « Tout voir », bouton…). */
  action?: ReactNode
  /** Niveau de titre (respecte la hiérarchie de la page). */
  as?: 'h2' | 'h3' | 'h4'
  className?: string
}

/** En-tête de carte : titre + description + action. */
export function CardHeader({ title, description, action, as: Heading = 'h2', className }: CardHeaderProps) {
  return (
    <div className={cn('mb-3 flex items-start justify-between gap-3', className)}>
      <div className="min-w-0">
        <Heading className="text-lg leading-tight font-bold text-ink">{title}</Heading>
        {description ? <p className="mt-0.5 text-sm text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}
