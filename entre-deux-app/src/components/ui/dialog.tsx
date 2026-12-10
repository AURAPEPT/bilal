'use client'

import { useEffect, useId, useRef, useTransition, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from './button'
import { IconButton } from './icon-button'
import { useToast } from './toast'

type ModalBaseProps = {
  /** Contrôlé : ouvre / ferme la fenêtre. */
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Titre (obligatoire : nomme la fenêtre pour les lecteurs d'écran). */
  title: ReactNode
  description?: ReactNode
  /** Masque visuellement le titre (il reste lu). */
  hideTitle?: boolean
  children?: ReactNode
  /** Boutons d'action, alignés à droite (empilés sur mobile). */
  footer?: ReactNode
  /** Échap, clic sur le fond et bouton × ferment la fenêtre (défaut : true). */
  dismissible?: boolean
  className?: string
}

type ModalProps = ModalBaseProps & {
  variant: 'dialog' | 'sheet'
  size: 'sm' | 'md' | 'lg'
  role?: 'dialog' | 'alertdialog'
}

const FOCUSABLE =
  'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

const sizes = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const

function Modal({
  open,
  onOpenChange,
  title,
  description,
  hideTitle = false,
  children,
  footer,
  dismissible = true,
  className,
  variant,
  size,
  role = 'dialog',
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const restoreFocus = useRef<HTMLElement | null>(null)
  const pointerDownOnBackdrop = useRef(false)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      dialog.showModal()
      // Focus initial : [data-autofocus], sinon 1er élément du contenu, sinon le dialogue.
      const target =
        dialog.querySelector<HTMLElement>('[data-autofocus]') ??
        dialog.querySelector<HTMLElement>(`[data-dialog-body] :is(${FOCUSABLE})`) ??
        dialog.querySelector<HTMLElement>(FOCUSABLE)
      target?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
      restoreFocus.current?.focus()
    }
  }, [open])

  const isSheet = variant === 'sheet'

  return (
    <dialog
      ref={ref}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault()
        if (dismissible) onOpenChange(false)
      }}
      onClose={() => {
        if (open) onOpenChange(false)
      }}
      onPointerDown={(event) => {
        pointerDownOnBackdrop.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (dismissible && pointerDownOnBackdrop.current && event.target === event.currentTarget) onOpenChange(false)
      }}
      className={cn(
        'overflow-hidden border border-line bg-surface p-0 text-ink shadow-pop open:flex open:flex-col',
        isSheet
          ? cn(
              'mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-full rounded-t-[1.75rem] border-x-0 border-b-0 open:animate-sheet-in',
              'md:m-auto md:max-h-[min(88dvh,52rem)] md:w-[calc(100%-2rem)] md:rounded-[1.75rem] md:border md:open:animate-pop-in',
              size === 'lg' ? 'md:max-w-2xl' : 'md:max-w-lg',
            )
          : cn('m-auto max-h-[min(88dvh,52rem)] w-[calc(100%-2rem)] rounded-[1.75rem] open:animate-pop-in', sizes[size]),
        className,
      )}
    >
      {open ? (
        <>
          {isSheet ? <div aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-line-strong/50 md:hidden" /> : null}
          <header className={cn('flex shrink-0 items-start gap-3 px-5 pb-3 sm:px-6', isSheet ? 'pt-3 md:pt-6' : 'pt-5 sm:pt-6')}>
            <div className={cn('min-w-0 flex-1', hideTitle && !description && 'sr-only')}>
              <h2 id={titleId} className={cn('text-xl leading-tight font-bold text-ink', hideTitle && 'sr-only')}>
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="mt-1.5 text-muted">
                  {description}
                </p>
              ) : null}
            </div>
            {dismissible ? (
              <IconButton icon={X} label="Fermer" size="sm" variant="secondary" onClick={() => onOpenChange(false)} className="-mr-1 -mt-1" />
            ) : null}
          </header>
          {children !== undefined ? (
            <div data-dialog-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
              {children}
            </div>
          ) : null}
          {footer ? (
            <footer
              className={cn(
                'flex shrink-0 flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:justify-end sm:px-6',
                isSheet && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
              )}
            >
              {footer}
            </footer>
          ) : null}
        </>
      ) : null}
    </dialog>
  )
}

export type DialogProps = ModalBaseProps & { size?: 'sm' | 'md' | 'lg' }

/**
 * Fenêtre modale centrée (<dialog> natif : focus piégé, Échap, fond inerte).
 * Le contenu n'est monté que lorsqu'elle est ouverte. Focus initial : élément
 * marqué `data-autofocus`, sinon premier champ du contenu.
 *
 * @example
 * <Dialog open={open} onOpenChange={setOpen} title="Nouveau groupe" footer={<Button>Créer</Button>}>…</Dialog>
 */
export function Dialog({ size = 'md', ...props }: DialogProps) {
  return <Modal variant="dialog" size={size} {...props} />
}

export type SheetProps = ModalBaseProps & { size?: 'md' | 'lg' }

/**
 * Panneau qui monte du bas sur mobile (centré à partir de md). Idéal pour
 * les choix rapides, filtres, formulaires courts sur téléphone.
 */
export function Sheet({ size = 'md', ...props }: SheetProps) {
  return <Modal variant="sheet" size={size} {...props} />
}

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Question précise : « Supprimer ce post ? » (pas « Êtes-vous sûr ? »). */
  title: string
  /** Conséquence : « Il disparaîtra pour tout le monde. Impossible de revenir en arrière. » */
  description?: ReactNode
  /** Verbe d'action : « Supprimer le post », « Bloquer Lina ». */
  confirmLabel: string
  cancelLabel?: string
  tone?: 'danger' | 'primary'
  /**
   * Action à confirmer (peut être async : le bouton affiche un spinner).
   * Retourne `false` pour garder la fenêtre ouverte (ex. erreur gérée par toi).
   */
  onConfirm: () => unknown
  children?: ReactNode
}

/** Confirmation d'une action importante ou destructive. Focus initial sur « Annuler ». */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Annuler',
  tone = 'danger',
  onConfirm,
  children,
}: ConfirmDialogProps) {
  const [pending, startTransition] = useTransition()
  const { error } = useToast()

  function confirm() {
    startTransition(async () => {
      try {
        const result = await onConfirm()
        if (result !== false) onOpenChange(false)
      } catch {
        error("Ça n'a pas marché", 'Vérifie ta connexion et réessaie dans un instant.')
      }
    })
  }

  return (
    <Modal
      variant="dialog"
      size="sm"
      role="alertdialog"
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending} data-autofocus>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={confirm} loading={pending}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}
