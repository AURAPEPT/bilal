import { Skeleton } from '@/components/ui'
import { cn } from '@/lib/cn'

const BUBBLES = [
  { mine: false, width: 'w-48' },
  { mine: false, width: 'w-64' },
  { mine: true, width: 'w-40' },
  { mine: false, width: 'w-56' },
  { mine: true, width: 'w-60' },
  { mine: true, width: 'w-32' },
]

/** Chargement d'une conversation (en-tête, bulles, composeur). Marque la vue « conversation ». */
export function ConversationSkeleton() {
  return (
    <div data-conversation-view="" className="flex h-shell min-h-0 flex-col pt-safe md:pt-0" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement de la conversation…
      </p>
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-surface px-4 py-3">
        <Skeleton circle className="size-10" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-2 overflow-hidden px-3 pb-4 md:px-5">
        {BUBBLES.map((bubble, index) => (
          <div key={index} className={cn('flex', bubble.mine ? 'justify-end' : 'justify-start')}>
            <Skeleton className={cn('h-10 max-w-[70%] rounded-[1.25rem]', bubble.width)} />
          </div>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-line bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Skeleton circle className="size-11" />
        <Skeleton className="h-11 flex-1 rounded-[1.375rem]" />
        <Skeleton circle className="size-11" />
      </div>
    </div>
  )
}
