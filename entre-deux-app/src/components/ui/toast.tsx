'use client'

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { cn } from '@/lib/cn'

export type ToastTone = 'info' | 'success' | 'error'

export type ToastOptions = {
  title: string
  description?: string
  tone?: ToastTone
  /**
   * Durée en ms (défaut : 5 s, 8 s pour une erreur). `Infinity` = jusqu'à fermeture.
   * Avec une `action`, le toast reste par défaut jusqu'à fermeture (le temps
   * d'y arriver au clavier ou au lecteur d'écran : WCAG 2.2.1).
   */
  duration?: number
  /** Action secondaire (ex. « Annuler »). Ferme le toast après le clic. */
  action?: { label: string; onClick: () => void }
}

type ToastItem = ToastOptions & { id: number }

export type ToastApi = {
  /** Affiche un toast et renvoie son id. */
  toast: (options: ToastOptions) => number
  success: (title: string, description?: string) => number
  error: (title: string, description?: string) => number
  info: (title: string, description?: string) => number
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastApi | null>(null)

/**
 * Accès aux toasts depuis un composant client.
 * @example const { success, error } = useToast(); success('Post publié', 'Il est visible dans le fil.')
 */
export function useToast(): ToastApi {
  const api = use(ToastContext)
  if (!api) throw new Error('useToast doit être utilisé sous <ToastProvider> (monté dans app/layout.tsx).')
  return api
}

const MAX_VISIBLE = 3

/** Fournit useToast() à toute l'app. Monté une fois dans le layout racine. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [announcement, setAnnouncement] = useState({ polite: '', assertive: '' })
  const nextId = useRef(0)

  // F8 : amène le focus sur le dernier toast (atteindre « Annuler » sans tout parcourir
  // au clavier) ; à sa fermeture, le focus revient là où il était.
  const regionRef = useRef<HTMLElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  const dismiss = useCallback((id: number) => {
    if (returnFocus.current && regionRef.current?.contains(document.activeElement)) {
      returnFocus.current.focus()
      returnFocus.current = null
    }
    setToasts((list) => list.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback((options: ToastOptions) => {
    nextId.current += 1
    const id = nextId.current
    setToasts((list) => [...list, { ...options, id }].slice(-MAX_VISIBLE))
    const text = [options.title, options.description, options.action && `${options.action.label} : touche F8`]
      .filter(Boolean)
      .join('. ')
    setAnnouncement(options.tone === 'error' ? { polite: '', assertive: text } : { polite: text, assertive: '' })
    return id
  }, [])

  const api = useMemo<ToastApi>(
    () => ({
      toast,
      dismiss,
      success: (title, description) => toast({ title, description, tone: 'success' }),
      error: (title, description) => toast({ title, description, tone: 'error' }),
      info: (title, description) => toast({ title, description, tone: 'info' }),
    }),
    [toast, dismiss],
  )

  const hasToasts = toasts.length > 0
  useEffect(() => {
    if (!hasToasts) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'F8') return
      const latest = regionRef.current?.querySelector<HTMLElement>('[data-toast]:last-child button')
      if (!latest) return
      event.preventDefault()
      if (!regionRef.current?.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
        returnFocus.current = document.activeElement
      }
      latest.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hasToasts])

  return (
    <ToastContext value={api}>
      {children}
      {/* Régions live toujours présentes : l'annonce part de façon fiable. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement.polite}
      </div>
      <div aria-live="assertive" aria-atomic="true" className="sr-only">
        {announcement.assertive}
      </div>
      {hasToasts ? (
        <section
          ref={regionRef}
          aria-label="Alertes et confirmations (F8)"
          className={cn(
            'pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-3',
            'bottom-[calc(var(--toast-offset,1rem)+env(safe-area-inset-bottom))] md:inset-x-auto md:right-6 md:bottom-6 md:items-end md:px-0',
          )}
        >
          {toasts.map((item) => (
            <Toast key={item.id} item={item} onDismiss={dismiss} />
          ))}
        </section>
      ) : null}
    </ToastContext>
  )
}

const toneStyles: Record<ToastTone, { icon: typeof Info; className: string }> = {
  info: { icon: Info, className: 'text-discut-ink' },
  success: { icon: CircleCheck, className: 'text-success' },
  error: { icon: CircleAlert, className: 'text-danger' },
}

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const tone = item.tone ?? 'info'
  const duration = item.duration ?? (item.action ? Infinity : tone === 'error' ? 8000 : 5000)
  const [paused, setPaused] = useState(false)
  const { icon: Icon, className: iconClass } = toneStyles[tone]

  useEffect(() => {
    if (paused || !Number.isFinite(duration)) return
    const timer = setTimeout(() => onDismiss(item.id), duration)
    return () => clearTimeout(timer)
  }, [paused, duration, item.id, onDismiss])

  return (
    <div
      data-toast=""
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-[26rem] animate-pop-in items-start gap-3 rounded-2xl border border-line bg-surface-2 p-3.5 pr-2 text-ink shadow-pop"
    >
      <Icon className={cn('mt-0.5 size-5 shrink-0', iconClass)} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-snug">{item.title}</p>
        {item.description ? <p className="mt-0.5 text-sm text-muted">{item.description}</p> : null}
        {item.action ? (
          <button
            type="button"
            onClick={() => {
              item.action?.onClick()
              onDismiss(item.id)
            }}
            className="tap-target mt-2 text-sm font-bold text-accent-text underline decoration-2 underline-offset-2"
          >
            {item.action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Fermer la notification"
        className="tap-target -my-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-3 hover:text-ink"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
