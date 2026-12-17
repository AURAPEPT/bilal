import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { cn } from '@/lib/cn'
import { IconButton } from '@/components/ui/icon-button'

export type PageHeaderProps = {
  /** Titre de la page (rendu en <h1> : un seul par page). */
  title: ReactNode
  /** Sous-titre court. */
  description?: ReactNode
  /** Petit texte au-dessus du titre (rubrique, contexte). */
  eyebrow?: ReactNode
  /** Flèche retour vers cette adresse (ex. « /messages »). */
  backHref?: string
  /** Nom accessible de la flèche retour (défaut : « Retour »). */
  backLabel?: string
  /** Boutons à droite du titre (IconButton, Button size="sm", DropdownMenu…). */
  actions?: ReactNode
  /** Onglets sous le titre : <TabsNav …/> ou <TabList …/>. */
  tabs?: ReactNode
  /**
   * true (défaut) : collé en haut à partir de md. 'always' : aussi sur mobile,
   * sous la barre du haut. false : défile avec la page.
   */
  sticky?: boolean | 'always'
  /** Masque visuellement le titre (il reste lu par les lecteurs d'écran). */
  hideTitle?: boolean
  className?: string
}

/**
 * En-tête de page : retour, titre (h1), actions, onglets. À placer en premier
 * dans <Page>. Il déborde sur les marges de la page pour que son fond flouté
 * couvre toute la largeur de la colonne.
 *
 * @example
 * <PageHeader title="Amis" description="Tes potes et les demandes en attente"
 *   tabs={<TabsNav label="Sections" items={[{ href: '/amis', label: 'Mes amis', exact: true }, { href: '/amis/demandes', label: 'Demandes', count: 2 }]} />} />
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  backHref,
  backLabel = 'Retour',
  actions,
  tabs,
  sticky = true,
  hideTitle = false,
  className,
}: PageHeaderProps) {
  return (
    <header
      data-page-header={sticky === 'always' ? 'always' : sticky ? 'sticky' : undefined}
      className={cn(
        'z-20 -mx-[var(--page-px,1rem)] px-[var(--page-px,1rem)] pb-3 pt-4 md:pt-6',
        sticky === 'always' && 'glass sticky top-[var(--shell-top,0px)]',
        sticky === true && 'md:glass md:sticky md:top-0',
        hideTitle && !backHref && !actions && !tabs && 'sr-only',
        className,
      )}
    >
      <div className="flex min-h-11 items-center gap-2">
        {backHref ? <IconButton href={backHref} icon={ArrowLeft} label={backLabel} className="-ml-2.5 shrink-0" /> : null}
        <div className={cn('min-w-0 flex-1', hideTitle && 'sr-only')}>
          {eyebrow ? <p className="mb-0.5 text-sm font-semibold text-accent-text">{eyebrow}</p> : null}
          <h1 className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-ink md:text-[2rem]">{title}</h1>
          {description ? <p className="mt-1 text-[0.9375rem] text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1.5">{actions}</div> : null}
      </div>
      {tabs ? <div className="-mx-[var(--page-px,1rem)] mt-4 overflow-x-auto px-[var(--page-px,1rem)] scrollbar-none">{tabs}</div> : null}
    </header>
  )
}
