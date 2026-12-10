import { cn } from '@/lib/cn'

export type DividerProps = {
  /** Texte centré sur le trait (ex. « ou »). */
  label?: string
  orientation?: 'horizontal' | 'vertical'
  className?: string
}

/**
 * Séparateur. Avec `label` (« ou »), le texte reste lu : un role="separator"
 * rendrait son contenu muet, donc seuls les traits sont décoratifs.
 */
export function Divider({ label, orientation = 'horizontal', className }: DividerProps) {
  if (orientation === 'vertical') {
    return <span role="separator" aria-orientation="vertical" className={cn('mx-1 w-px self-stretch bg-line', className)} />
  }
  if (!label) return <hr className={cn('border-0 border-t border-line', className)} />
  return (
    <div className={cn('flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-muted', className)}>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
      <span>{label}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-line" />
    </div>
  )
}
