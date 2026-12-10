'use client'

import Link from 'next/link'
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from './button'
import { iconButtonVariants } from './icon-button'

/** Entrée de menu côté client : l'icône arrive déjà rendue (iconNode). */
export type DropdownMenuClientItem =
  | {
      label: string
      iconNode?: ReactNode
      onSelect?: () => void
      href?: string
      tone?: 'default' | 'danger'
      disabled?: boolean
      separator?: undefined
    }
  | { separator: true }

export type DropdownMenuClientProps = {
  label: string
  items: DropdownMenuClientItem[]
  /** Icône du déclencheur, déjà rendue. */
  triggerIconNode: ReactNode
  triggerText?: string
  triggerVariant?: 'ghost' | 'secondary'
  triggerSize?: 'sm' | 'md'
  align?: 'start' | 'end'
  className?: string
}

const noop = () => () => {}
const popoverSupported = () => typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype

/** Partie client de <DropdownMenu> (voir dropdown-menu.tsx). @internal */
export function DropdownMenuClient({
  label,
  items,
  triggerIconNode,
  triggerText,
  triggerVariant = 'ghost',
  triggerSize = 'sm',
  align = 'end',
  className,
}: DropdownMenuClientProps) {
  const supportsPopover = useSyncExternalStore(noop, popoverSupported, () => true)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  function menuItems() {
    return Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])
  }

  function position() {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger || !menu) return
    const rect = trigger.getBoundingClientRect()
    const estimated = Math.min(items.length * 46 + 16, window.innerHeight - 16)
    const below = rect.bottom + 6 + estimated <= window.innerHeight - 8 || rect.top < estimated
    menu.style.top = below ? `${rect.bottom + 6}px` : 'auto'
    menu.style.bottom = below ? 'auto' : `${window.innerHeight - rect.top + 6}px`
    if (align === 'end') {
      menu.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`
      menu.style.left = 'auto'
    } else {
      menu.style.left = `${Math.max(8, rect.left)}px`
      menu.style.right = 'auto'
    }
  }

  function hide(restoreFocus = true) {
    if (supportsPopover && menuRef.current?.matches(':popover-open')) menuRef.current.hidePopover()
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    function onScroll(event: Event) {
      if (menuRef.current?.contains(event.target as Node)) return
      hide(false)
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      hide(false)
    }
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', onScroll)
    if (!supportsPopover) document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  })

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const list = menuItems()
    const index = list.indexOf(document.activeElement as HTMLElement)
    const focusAt = (i: number) => list[(i + list.length) % list.length]?.focus()
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        focusAt(index + 1)
        break
      case 'ArrowUp':
        event.preventDefault()
        focusAt(index - 1)
        break
      case 'Home':
        event.preventDefault()
        focusAt(0)
        break
      case 'End':
        event.preventDefault()
        focusAt(list.length - 1)
        break
      case 'Escape':
        event.preventDefault()
        hide()
        break
      case 'Tab':
        hide(false)
        break
    }
  }

  const triggerProps = {
    ref: triggerRef,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': open,
    'aria-controls': menuId,
    popoverTarget: supportsPopover ? menuId : undefined,
    // Repli sans API Popover : bascule manuelle, puis position + focus au prochain rendu.
    onClick: supportsPopover
      ? undefined
      : () => {
          setOpen((value) => !value)
          requestAnimationFrame(() => {
            position()
            menuItems()[0]?.focus()
          })
        },
  }

  return (
    <div className={cn('inline-flex', className)}>
      {triggerText ? (
        <Button variant={triggerVariant} size={triggerSize} iconRight={ChevronDown} {...triggerProps}>
          {triggerText}
          <span className="sr-only"> — {label}</span>
        </Button>
      ) : (
        <button
          type="button"
          aria-label={label}
          title={label}
          className={iconButtonVariants({ variant: triggerVariant, size: triggerSize })}
          {...triggerProps}
        >
          {triggerIconNode}
        </button>
      )}
      <div
        ref={menuRef}
        id={menuId}
        popover="auto"
        role="menu"
        aria-label={label}
        data-open={!supportsPopover && open ? '' : undefined}
        onBeforeToggle={(event) => {
          if (event.newState === 'open') position()
        }}
        onToggle={(event) => {
          const isOpen = event.newState === 'open'
          setOpen(isOpen)
          if (isOpen) requestAnimationFrame(() => menuItems()[0]?.focus())
        }}
        onKeyDown={onMenuKeyDown}
        className="m-0 w-max min-w-52 max-w-[min(20rem,calc(100vw-1rem))] animate-pop-in rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-pop"
      >
        {items.map((item, index) => {
          if (item.separator) return <div key={`sep-${index}`} role="separator" className="mx-2 my-1 h-px bg-line" />
          const itemClass = cn(
            'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-[0.9375rem] font-medium',
            'hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-offset-[-3px]',
            item.tone === 'danger' ? 'text-danger' : 'text-ink',
            item.disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
          )
          const content = (
            <>
              {item.iconNode}
              <span className="min-w-0 truncate">{item.label}</span>
            </>
          )
          if (item.href && !item.disabled) {
            return (
              <Link key={item.label} href={item.href} role="menuitem" tabIndex={-1} className={itemClass} onClick={() => hide(false)}>
                {content}
              </Link>
            )
          }
          return (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={item.disabled || undefined}
              className={itemClass}
              onClick={() => {
                if (item.disabled) return
                hide()
                item.onSelect?.()
              }}
            >
              {content}
            </button>
          )
        })}
      </div>
    </div>
  )
}
