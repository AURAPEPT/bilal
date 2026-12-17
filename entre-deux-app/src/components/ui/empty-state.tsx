import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

const tones = {
  accent: { blob: 'text-accent-soft', sticker: 'bg-accent text-accent-ink', spark: 'text-accent' },
  sun: { blob: 'text-tip-soft', sticker: 'bg-sun text-sticker-ink', spark: 'text-sun' },
  mint: { blob: 'text-sortie-soft', sticker: 'bg-mint text-sticker-ink', spark: 'text-mint' },
  sky: { blob: 'text-discut-soft', sticker: 'bg-sky text-sticker-ink', spark: 'text-sky' },
  lilac: { blob: 'text-cdd-soft', sticker: 'bg-lilac text-sticker-ink', spark: 'text-lilac' },
  rose: { blob: 'text-moral-soft', sticker: 'bg-rose text-sticker-ink', spark: 'text-rose' },
  tangerine: { blob: 'text-interim-soft', sticker: 'bg-tangerine text-sticker-ink', spark: 'text-tangerine' },
} as const

export type EmptyStateTone = keyof typeof tones

export type EmptyStateProps = {
  /** Icône lucide au centre de l'illustration. */
  icon: LucideIcon
  tone?: EmptyStateTone
  /** Ce qu'est l'écran / pourquoi il est vide. Court. */
  title: string
  /** Comment démarrer. */
  description?: ReactNode
  /** Bouton(s) d'action. */
  action?: ReactNode
  /** Niveau du titre selon la page (h2 par défaut). */
  as?: 'h2' | 'h3'
  /** compact : dans une carte ou un rail. */
  size?: 'md' | 'sm'
  className?: string
}

/**
 * État vide illustré : illustration « sticker » + titre + texte + action.
 * @example <EmptyState icon={Inbox} tone="sky" title="Pas encore de message" description="Écris à un·e ami·e pour lancer la discussion." action={<Button href="/amis">Voir mes amis</Button>} />
 */
export function EmptyState({ icon: Icon, tone = 'accent', title, description, action, as: Heading = 'h2', size = 'md', className }: EmptyStateProps) {
  const t = tones[tone]
  return (
    <div className={cn('flex flex-col items-center text-center', size === 'md' ? 'px-6 py-12' : 'px-4 py-8', className)}>
      <div aria-hidden="true" className={cn('relative', size === 'md' ? 'h-32 w-40' : 'h-24 w-32')}>
        <svg viewBox="0 0 160 128" className={cn('absolute inset-0 size-full', t.blob)}>
          <path
            fill="currentColor"
            d="M83 8c23 1 47 9 59 28 12 18 9 44-4 61-13 18-37 27-60 26-24-1-49-9-62-28C3 76 3 51 13 34 24 16 59 7 83 8Z"
          />
        </svg>
        <svg viewBox="0 0 24 24" className={cn('absolute right-3 top-1 size-6', t.spark)} fill="currentColor">
          <path d="M12 0c.6 5.6 2.4 8.4 7.6 9.6L24 12l-4.4 1.4c-5.2 1.2-7 4-7.6 9.6-.6-5.6-2.4-8.4-7.6-9.6L0 12l4.4-1.4C9.6 9.4 11.4 6.6 12 0Z" />
        </svg>
        <svg viewBox="0 0 40 12" className={cn('absolute bottom-3 left-1 w-10', t.spark)} fill="none">
          <path d="M2 8c4-6 8-6 12 0s8 6 12 0 8-6 12 0" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <div
          className={cn(
            'absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 -rotate-6 items-center justify-center rounded-2xl border-2 border-sticker-ink shadow-sticker',
            size === 'md' ? 'size-18' : 'size-14',
            t.sticker,
          )}
        >
          <Icon className={size === 'md' ? 'size-9' : 'size-7'} strokeWidth={2.25} />
        </div>
      </div>
      <Heading className={cn('mt-5 font-bold text-ink', size === 'md' ? 'text-xl' : 'text-lg')}>{title}</Heading>
      {description ? <p className="mt-2 max-w-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{action}</div> : null}
    </div>
  )
}
