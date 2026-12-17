import { cn } from '@/lib/cn'

const sizes = { xs: 'size-3.5', sm: 'size-4', md: 'size-5', lg: 'size-8' } as const

export type SpinnerProps = {
  size?: keyof typeof sizes
  /** Texte lu par les lecteurs d'écran. Passe `null` si le parent annonce déjà le chargement. */
  label?: string | null
  className?: string
}

/** Indicateur de chargement circulaire (couleur = currentColor). */
export function Spinner({ size = 'md', label = 'Chargement…', className }: SpinnerProps) {
  return (
    <span role={label ? 'status' : undefined} className={cn('inline-flex shrink-0', className)}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className={cn('animate-spin', sizes[size])}
      >
        <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
        <path d="M21.5 12A9.5 9.5 0 0 0 12 2.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  )
}
