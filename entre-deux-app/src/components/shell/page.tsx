import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

const widths = {
  /** Colonne de lecture (fil, post, profil, amis, notifications…) : 640 px. */
  feed: 'max-w-feed',
  /** Pages larges (paramètres, création de groupe, messages sur desktop) : 1024 px. */
  wide: 'max-w-5xl',
  /** Pleine largeur, sans marges : la page gère tout (ex. messages à deux volets). */
  full: 'max-w-none',
} as const

export type PageProps = {
  children: ReactNode
  /**
   * Rail droit (≥ 1280 px uniquement, caché en dessous) : contenu secondaire,
   * jamais indispensable. Passe un <RightRail>.
   */
  rail?: ReactNode
  width?: keyof typeof widths
  /**
   * Mobile : masque la barre du haut et la barre d'onglets (conversation ouverte…).
   * Ta page gère alors sa hauteur (`h-shell pt-safe pb-safe`) et son bouton retour.
   */
  immersive?: boolean
  className?: string
}

/**
 * Conteneur de page de l'espace connecté : largeur, marges, rail droit.
 *
 * @example
 * <Page rail={<RightRail><RailSection title="Bons plans du jour">…</RailSection></RightRail>}>
 *   <PageHeader title="Fil" tabs={<TabsNav … />} />
 *   …
 * </Page>
 */
export function Page({ children, rail, width = 'feed', immersive = false, className }: PageProps) {
  const full = width === 'full'
  const withRail = Boolean(rail) && !full
  return (
    <div
      data-immersive={immersive ? '' : undefined}
      className={cn(
        full ? '[--page-px:0px]' : '[--page-px:1rem] px-(--page-px) pb-14 md:[--page-px:1.5rem] md:pb-16',
        className,
      )}
    >
      <div
        className={cn(
          'mx-auto w-full',
          widths[width],
          withRail &&
            'xl:grid xl:max-w-[calc(var(--container-feed)+var(--container-rail)+2rem)] xl:grid-cols-[minmax(0,1fr)_var(--container-rail)] xl:gap-8',
        )}
      >
        <div className="min-w-0">{children}</div>
        {withRail ? (
          <div className="hidden xl:block">
            <div className="sticky top-0 max-h-dvh overflow-y-auto py-6 scrollbar-none">{rail}</div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
