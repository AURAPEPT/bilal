'use client'

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { cn } from '@/lib/cn'

export type LightboxImage = { url: string; alt?: string }

export type LightboxProps = {
  images: LightboxImage[]
  /** Index de l'image affichée ; `null` = fermé. */
  index: number | null
  onIndexChange: (index: number | null) => void
}

const navButton =
  'absolute top-1/2 flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white backdrop-blur transition-colors hover:bg-white/24'

/**
 * Visionneuse plein écran (<dialog> natif). Flèches ←/→, balayage sur mobile, Échap pour fermer.
 * @example <Lightbox images={photos} index={openIndex} onIndexChange={setOpenIndex} />
 */
export function Lightbox({ images, index, onIndexChange }: LightboxProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const restoreFocus = useRef<HTMLElement | null>(null)
  const swipeStart = useRef<number | null>(null)
  const open = index !== null && images.length > 0
  const current = open ? Math.min(Math.max(index, 0), images.length - 1) : 0
  const count = images.length

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
      restoreFocus.current?.focus()
    }
  }, [open])

  const go = (delta: number) => onIndexChange((current + delta + count) % count)

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (count < 2) return
    if (event.key === 'ArrowRight') go(1)
    if (event.key === 'ArrowLeft') go(-1)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    swipeStart.current = event.clientX
  }
  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (swipeStart.current === null || count < 2) return
    const delta = event.clientX - swipeStart.current
    swipeStart.current = null
    if (Math.abs(delta) > 50) go(delta < 0 ? 1 : -1)
  }

  const image = open ? images[current] : null

  return (
    <dialog
      ref={ref}
      aria-label={count > 1 ? `Photo ${current + 1} sur ${count}` : 'Photo'}
      onCancel={(event) => {
        event.preventDefault()
        onIndexChange(null)
      }}
      onClose={() => {
        if (open) onIndexChange(null)
      }}
      onKeyDown={onKeyDown}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/92 p-0 text-white backdrop:bg-black/70 open:flex open:flex-col open:animate-fade-in"
    >
      {image ? (
        <>
          <div className="flex h-14 shrink-0 items-center justify-between px-3 pt-safe">
            <p className="px-2 text-sm font-semibold tabular-nums" aria-hidden={count < 2}>
              {count > 1 ? `${current + 1} / ${count}` : ''}
            </p>
            <button
              type="button"
              onClick={() => onIndexChange(null)}
              aria-label="Fermer la photo"
              className="flex size-11 cursor-pointer items-center justify-center rounded-full bg-white/12 hover:bg-white/24"
            >
              <X className="size-5" />
            </button>
          </div>
          <div
            className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
          >
            {/* URL signée Supabase : <img> natif. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={image.url}
              src={image.url}
              alt={image.alt ?? ''}
              draggable={false}
              className="max-h-full max-w-full animate-fade-in select-none rounded-lg object-contain"
            />
            {count > 1 ? (
              <>
                <button type="button" onClick={() => go(-1)} aria-label="Photo précédente" className={cn(navButton, 'left-3')}>
                  <ChevronLeft className="size-6" />
                </button>
                <button type="button" onClick={() => go(1)} aria-label="Photo suivante" className={cn(navButton, 'right-3')}>
                  <ChevronRight className="size-6" />
                </button>
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </dialog>
  )
}
