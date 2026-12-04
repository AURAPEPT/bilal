'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  createContext,
  Suspense,
  use,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { cn } from '@/lib/cn'

/** Style commun d'un onglet (pilule ; actif = encre inversée). */
function tabClasses(active: boolean, block: boolean) {
  return cn(
    'relative inline-flex h-10 shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors duration-150',
    block && 'flex-1',
    active ? 'bg-ink text-bg' : 'text-muted hover:bg-surface-2 hover:text-ink',
  )
}

function TabCount({ count, active }: { count: number; active: boolean }) {
  return (
    <span
      className={cn(
        'min-w-5 rounded-full px-1.5 text-center text-xs font-bold tabular-nums',
        active ? 'bg-bg/15 text-bg' : 'bg-accent text-accent-ink',
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}

/* ---------------------------------------------------------------------------
   TabsNav — onglets qui sont des liens (chaque onglet = une URL)
--------------------------------------------------------------------------- */

export type TabsNavItem = {
  href: string
  label: string
  /** Pastille de compteur (ex. demandes en attente). */
  count?: number
  /** Actif uniquement si le chemin est exactement égal (sinon : préfixe). */
  exact?: boolean
}

export type TabsNavProps = {
  items: TabsNavItem[]
  /** Nom de la navigation, ex. « Sections des amis ». */
  label: string
  /** href de l'onglet actif. Sinon déduit de l'URL courante. */
  activeHref?: string
  /** Onglets de largeur égale (mobile). */
  block?: boolean
  className?: string
}

function isItemActive(item: TabsNavItem, pathname: string, search: URLSearchParams | null) {
  const [path, query] = item.href.split('?')
  if (query) {
    if (pathname !== path || !search) return false
    const wanted = new URLSearchParams(query)
    for (const [key, value] of wanted) if (search.get(key) !== value) return false
    return true
  }
  if (item.exact) return pathname === path
  return pathname === path || pathname.startsWith(`${path}/`)
}

function TabsNavList({ items, active, block }: { items: TabsNavItem[]; active: (item: TabsNavItem) => boolean; block: boolean }) {
  return (
    <ul className={cn('flex gap-1', block && 'w-full')}>
      {items.map((item) => {
        const isActive = active(item)
        return (
          <li key={item.href} className={cn(block && 'flex flex-1')}>
            <Link href={item.href} aria-current={isActive ? 'page' : undefined} className={tabClasses(isActive, block)}>
              {item.label}
              {item.count ? <TabCount count={item.count} active={isActive} /> : null}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function TabsNavFromUrl({ items, block }: { items: TabsNavItem[]; block: boolean }) {
  const pathname = usePathname()
  const search = useSearchParams()
  // Un onglet avec query gagne sur l'onglet « nu » du même chemin.
  const withQuery = items.find((item) => item.href.includes('?') && isItemActive(item, pathname, search))
  const active = (item: TabsNavItem) =>
    withQuery ? item === withQuery : !item.href.includes('?') && isItemActive(item, pathname, search)
  return <TabsNavList items={items} active={active} block={block} />
}

/**
 * Onglets de navigation (liens). L'onglet actif porte aria-current="page".
 * @example <TabsNav label="Sections" items={[{ href: '/amis', label: 'Mes amis', exact: true }, { href: '/amis/demandes', label: 'Demandes', count: 2 }]} />
 */
export function TabsNav({ items, label, activeHref, block = false, className }: TabsNavProps) {
  return (
    <nav aria-label={label} className={cn('scrollbar-none -mx-1 overflow-x-auto px-1', className)}>
      {activeHref !== undefined ? (
        <TabsNavList items={items} active={(item) => item.href === activeHref} block={block} />
      ) : (
        <Suspense fallback={<TabsNavList items={items} active={() => false} block={block} />}>
          <TabsNavFromUrl items={items} block={block} />
        </Suspense>
      )}
    </nav>
  )
}

/* ---------------------------------------------------------------------------
   Tabs — onglets ARIA (boutons + panneaux, sans changement d'URL)
--------------------------------------------------------------------------- */

type TabsContextValue = { value: string; setValue: (value: string) => void; baseId: string }
const TabsContext = createContext<TabsContextValue | null>(null)

function useTabs() {
  const ctx = use(TabsContext)
  if (!ctx) throw new Error('Tab/TabList/TabPanel doivent être dans <Tabs>.')
  return ctx
}

const safeId = (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, '-')

export type TabsProps = {
  /** Valeur initiale (non contrôlé). */
  defaultValue?: string
  /** Valeur contrôlée. */
  value?: string
  onValueChange?: (value: string) => void
  className?: string
  children: ReactNode
}

/**
 * Onglets ARIA (tablist/tab/tabpanel, flèches gauche/droite, Début/Fin).
 * @example
 * <Tabs defaultValue="posts">
 *   <TabList label="Contenu du profil"><Tab value="posts">Posts</Tab><Tab value="offres">Bons plans</Tab></TabList>
 *   <TabPanel value="posts">…</TabPanel><TabPanel value="offres">…</TabPanel>
 * </Tabs>
 */
export function Tabs({ defaultValue = '', value, onValueChange, className, children }: TabsProps) {
  const [internal, setInternal] = useState(defaultValue)
  const baseId = useId().replace(/:/g, '')
  const current = value ?? internal
  const setValue = (next: string) => {
    if (value === undefined) setInternal(next)
    onValueChange?.(next)
  }
  return (
    <TabsContext value={{ value: current, setValue, baseId }}>
      <div className={className}>{children}</div>
    </TabsContext>
  )
}

export function TabList({ label, block = false, className, children }: { label: string; block?: boolean; className?: string; children: ReactNode }) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])'))
    const index = tabs.indexOf(document.activeElement as HTMLButtonElement)
    if (index === -1) return
    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    tabs[next].focus()
    tabs[next].click()
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('scrollbar-none flex gap-1 overflow-x-auto', block && 'w-full', className)}
    >
      {children}
    </div>
  )
}

export function Tab({ value, count, disabled, block = false, children }: { value: string; count?: number; disabled?: boolean; block?: boolean; children: ReactNode }) {
  const { value: current, setValue, baseId } = useTabs()
  const selected = current === value
  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-onglet-${safeId(value)}`}
      aria-selected={selected}
      aria-controls={`${baseId}-panneau-${safeId(value)}`}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      onClick={() => setValue(value)}
      className={cn(tabClasses(selected, block), 'disabled:cursor-not-allowed disabled:opacity-50')}
    >
      {children}
      {count ? <TabCount count={count} active={selected} /> : null}
    </button>
  )
}

export function TabPanel({ value, className, children }: { value: string; className?: string; children: ReactNode }) {
  const { value: current, baseId } = useTabs()
  return (
    <div
      role="tabpanel"
      id={`${baseId}-panneau-${safeId(value)}`}
      aria-labelledby={`${baseId}-onglet-${safeId(value)}`}
      hidden={current !== value}
      tabIndex={0}
      className={cn('rounded-xl focus-visible:outline-offset-4', className)}
    >
      {current === value ? children : null}
    </div>
  )
}
