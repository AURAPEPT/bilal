import { cn } from '@/lib/cn'

/**
 * Le symbole : un trait d'union entre deux points — « entre deux ».
 * Couleurs fixes (corail + encre) : lisible sur les deux thèmes.
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn('shrink-0', className)}
    >
      <rect width="48" height="48" rx="15" fill="#ff5a46" />
      <g transform="rotate(-16 24 24)" fill="#1d1b4b">
        <circle cx="10" cy="24" r="4.5" />
        <rect x="16.5" y="19.5" width="15" height="9" rx="4.5" />
        <circle cx="38" cy="24" r="4.5" />
      </g>
    </svg>
  )
}

const sizes = {
  sm: { mark: 'size-8', text: 'text-xl', pill: 'h-[0.2em] w-[0.42em]' },
  md: { mark: 'size-9', text: 'text-2xl', pill: 'h-[0.2em] w-[0.42em]' },
  lg: { mark: 'size-12', text: 'text-4xl', pill: 'h-[0.19em] w-[0.42em]' },
} as const

export type LogoProps = {
  /** full : symbole + nom ; mark : symbole seul ; wordmark : nom seul. */
  variant?: 'full' | 'mark' | 'wordmark'
  size?: keyof typeof sizes
  /** À mettre si le logo est dans un lien qui a déjà un nom accessible. */
  decorative?: boolean
  className?: string
}

/**
 * Logo Entre-Deux. Le trait d'union du nom est une pastille corail inclinée.
 * @example <Link href="/" aria-label="Entre-Deux, accueil"><Logo decorative /></Link>
 */
export function Logo({ variant = 'full', size = 'md', decorative = false, className }: LogoProps) {
  const s = sizes[size]
  return (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'Entre-Deux'}
      aria-hidden={decorative || undefined}
      className={cn('inline-flex select-none items-center gap-2.5', className)}
    >
      {variant !== 'wordmark' ? <LogoMark className={s.mark} /> : null}
      {variant !== 'mark' ? (
        <span className={cn('display-tight inline-flex items-center leading-none text-ink', s.text)}>
          entre
          {/* Vrai trait d'union (copier-coller, nom visible = « entre-deux »), dessiné en pastille. */}
          <span className={cn('mx-[0.06em] inline-block -rotate-12 overflow-hidden rounded-full bg-accent text-transparent', s.pill)}>
            -
          </span>
          deux
        </span>
      ) : null}
    </span>
  )
}
