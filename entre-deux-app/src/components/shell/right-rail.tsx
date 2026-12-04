import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Card, CardHeader } from '@/components/ui/card'

export type RightRailProps = {
  /** Nom du repère (landmark) lu par les lecteurs d'écran. */
  label?: string
  children: ReactNode
  className?: string
}

/**
 * Rail droit (≥ 1280 px). À passer à <Page rail={…}>. N'y mets que du
 * contenu secondaire : il est masqué sur mobile et tablette.
 */
export function RightRail({ label = 'En complément', children, className }: RightRailProps) {
  return (
    <aside aria-label={label} className={cn('flex flex-col gap-4', className)}>
      {children}
    </aside>
  )
}

export type RailSectionProps = {
  title: ReactNode
  description?: ReactNode
  /** Lien « Tout voir », bouton… */
  action?: ReactNode
  children: ReactNode
  className?: string
}

/** Bloc titré du rail (carte). Titre en <h2>. */
export function RailSection({ title, description, action, children, className }: RailSectionProps) {
  return (
    <Card as="section" padding="md" className={cn('shadow-none', className)}>
      <CardHeader title={title} description={description} action={action} />
      {children}
    </Card>
  )
}
