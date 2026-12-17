'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { createContext, Suspense, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Bell, CircleUserRound, LogOut, Plus, Settings, ShieldCheck, Smile } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/dialog'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import { IconButton } from '@/components/ui/icon-button'
import { Logo, LogoMark } from '@/components/ui/logo'
import { Skeleton } from '@/components/ui/skeleton'
import { ThemeSwitch } from '@/components/ui/theme'
import { LegalLinks } from './legal-links'
import { activeNavKey, COMPOSE_HREF, formatCount, navItems, TAB_BAR_KEYS, type NavItem, type NavKey } from './nav'

/** Adresse du gestionnaire de déconnexion (POST, agent COMPTES). */
const SIGN_OUT_ACTION = '/auth/deconnexion'

export type ShellViewer = {
  username: string
  displayName: string
  /** URL publique de l'avatar (avatarUrl(profile.avatar_path)). */
  avatarUrl?: string | null
}

export type AppShellProps = {
  /** Membre connecté (null pendant le chargement : squelettes à la place). */
  viewer: ShellViewer | null
  /** Notifications non lues (pastille cloche / « Notifications »). */
  unreadNotifications?: number
  /** Conversations non lues (pastille « Messages »). */
  unreadMessages?: number
  /** Affiche le lien « Modération » (/admin). Vient de `rpc('is_moderator')` : jamais une garantie d'accès. */
  isModerator?: boolean
  /** Force le chemin servant à l'état actif (aperçus, tests). Défaut : l'URL courante. */
  activePath?: string
  children: ReactNode
}

/* ---------------------------------------------------------------------------
   Compteurs non lus partagés (pastilles), modifiables côté client
--------------------------------------------------------------------------- */

type CountUpdate = number | ((current: number) => number)

export type ShellBadges = {
  unreadMessages: number
  unreadNotifications: number
  setUnreadMessages: (next: CountUpdate) => void
  setUnreadNotifications: (next: CountUpdate) => void
}

const ShellBadgesContext = createContext<ShellBadges | null>(null)

const noopBadges: ShellBadges = {
  unreadMessages: 0,
  unreadNotifications: 0,
  setUnreadMessages: () => {},
  setUnreadNotifications: () => {},
}

/**
 * Lit / met à jour les pastilles de la coquille depuis une page (ex. temps réel :
 * `setUnreadMessages((n) => n + 1)`). Les valeurs repartent de celles du serveur
 * à chaque rafraîchissement du layout (router.refresh(), refresh() d'une action).
 * Hors coquille : valeurs à 0 et fonctions sans effet.
 */
export function useShellBadges(): ShellBadges {
  return use(ShellBadgesContext) ?? noopBadges
}

function countLabel(key: NavKey, count: number) {
  const s = count > 1 ? 's' : ''
  if (key === 'messages') return `${formatCount(count)} conversation${s} non lue${s}`
  return `${formatCount(count)} non lue${s}`
}

type Counts = Partial<Record<NavKey, number>>

/* ---------------------------------------------------------------------------
   AppShell
--------------------------------------------------------------------------- */

/**
 * Coquille de l'espace connecté : barre latérale (md+), barre du haut et barre
 * d'onglets (mobile), zone de contenu `<main id="contenu">`.
 * Montée par src/app/(app)/layout.tsx — les pages n'ont rien à faire, sauf
 * utiliser <Page> et <PageHeader>.
 */
export function AppShell({
  viewer,
  unreadNotifications = 0,
  unreadMessages = 0,
  isModerator = false,
  activePath,
  children,
}: AppShellProps) {
  // Les valeurs serveur font foi à chaque nouveau rendu du layout ; entre-temps,
  // les pages peuvent les ajuster (useShellBadges).
  const [source, setSource] = useState({
    messages: unreadMessages,
    notifications: unreadNotifications,
  })
  const [live, setLive] = useState(source)
  if (source.messages !== unreadMessages || source.notifications !== unreadNotifications) {
    const next = {
      messages: unreadMessages,
      notifications: unreadNotifications,
    }
    setSource(next)
    setLive(next)
  }

  const setUnreadMessages = useCallback((next: CountUpdate) => {
    setLive((c) => ({
      ...c,
      messages: Math.max(0, typeof next === 'function' ? next(c.messages) : next),
    }))
  }, [])
  const setUnreadNotifications = useCallback((next: CountUpdate) => {
    setLive((c) => ({
      ...c,
      notifications: Math.max(0, typeof next === 'function' ? next(c.notifications) : next),
    }))
  }, [])

  const badges = useMemo<ShellBadges>(
    () => ({
      unreadMessages: live.messages,
      unreadNotifications: live.notifications,
      setUnreadMessages,
      setUnreadNotifications,
    }),
    [live, setUnreadMessages, setUnreadNotifications],
  )

  const username = viewer?.username ?? null
  const items = navItems(username, isModerator)
  const counts: Counts = {
    messages: live.messages,
    notifications: live.notifications,
  }

  return (
    <ShellBadgesContext value={badges}>
      <div data-app-shell="" className="min-h-dvh md:grid md:grid-cols-[5.5rem_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Sidebar items={items} counts={counts} viewer={viewer} activePath={activePath} />
        <div className="flex min-w-0 flex-col pb-(--shell-bottom)">
          <MobileTopBar viewer={viewer} unreadNotifications={live.notifications} isModerator={isModerator} />
          <main id="contenu" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <ShellFooter />
        </div>
        <MobileTabBar items={items} counts={counts} username={username} activePath={activePath} />
      </div>
    </ShellBadgesContext>
  )
}

/* ---------------------------------------------------------------------------
   Barre latérale (md : icônes seules ; lg : icônes + libellés)
--------------------------------------------------------------------------- */

function Sidebar({
  items,
  counts,
  viewer,
  activePath,
}: {
  items: NavItem[]
  counts: Counts
  viewer: ShellViewer | null
  activePath?: string
}) {
  const username = viewer?.username ?? null
  return (
    <header className="sticky top-0 hidden h-dvh p-3 md:block">
      <div className="flex h-full flex-col rounded-[1.75rem] border border-line bg-surface px-2.5 py-4 lg:px-3 lg:py-5">
        <Link
          href="/fil"
          aria-label="Entre-Deux, aller au fil"
          className="mb-5 flex items-center justify-center rounded-2xl p-1 lg:justify-start lg:px-2"
        >
          <LogoMark className="size-10 lg:hidden" />
          <Logo size="md" decorative className="hidden lg:inline-flex" />
        </Link>

        <nav aria-label="Navigation principale" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-1 scrollbar-none">
          {activePath !== undefined ? (
            <SidebarLinks items={items} counts={counts} active={activeNavKey(activePath, username)} />
          ) : (
            <Suspense fallback={<SidebarLinks items={items} counts={counts} active={null} />}>
              <ActiveSidebarLinks items={items} counts={counts} username={username} />
            </Suspense>
          )}
        </nav>

        <div className="mt-3 flex justify-center">
          <Button href={COMPOSE_HREF} icon={Plus} size="lg" block className="hidden lg:inline-flex">
            Poster
          </Button>
          <IconButton href={COMPOSE_HREF} icon={Plus} label="Poster" variant="primary" size="lg" className="lg:hidden" />
        </div>

        <AccountCard viewer={viewer} />
      </div>
    </header>
  )
}

function ActiveSidebarLinks({ items, counts, username }: { items: NavItem[]; counts: Counts; username: string | null }) {
  const pathname = usePathname()
  return <SidebarLinks items={items} counts={counts} active={activeNavKey(pathname, username)} />
}

function SidebarLinks({ items, counts, active }: { items: NavItem[]; counts: Counts; active: NavKey | null }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const isActive = item.key === active
        const count = counts[item.key] ?? 0
        const Icon = item.icon
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              title={item.label}
              className={cn(
                'group flex h-12 items-center justify-center gap-3 rounded-2xl px-1.5 text-[0.9375rem] font-semibold transition-colors duration-150 lg:justify-start lg:px-2',
                isActive ? 'text-ink' : 'text-muted hover:bg-surface-2 hover:text-ink',
              )}
            >
              <span
                className={cn(
                  'relative flex size-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 ease-spring',
                  isActive ? '-rotate-6 bg-ink text-bg shadow-sticker-sm' : 'group-hover:-rotate-6',
                )}
              >
                <Icon className="size-5" strokeWidth={isActive ? 2.5 : 2} />
                {count > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -right-1.5 -top-1.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-accent px-1 text-[0.6875rem] font-bold leading-none tabular-nums text-accent-ink ring-2 ring-surface lg:hidden"
                  >
                    {formatCount(count)}
                  </span>
                ) : null}
              </span>
              <span className={cn('sr-only lg:not-sr-only', isActive && 'font-bold')}>{item.label}</span>
              {count > 0 ? (
                <>
                  <span
                    aria-hidden="true"
                    className="ml-auto hidden h-6 min-w-6 items-center justify-center rounded-full bg-accent px-2 text-xs font-bold tabular-nums text-accent-ink lg:inline-flex"
                  >
                    {formatCount(count)}
                  </span>
                  <span className="sr-only">, {countLabel(item.key, count)}</span>
                </>
              ) : null}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function AccountCard({ viewer }: { viewer: ShellViewer | null }) {
  const signOutForm = useRef<HTMLFormElement>(null)

  if (!viewer) {
    return (
      <div className="mt-4 flex items-center justify-center gap-3 border-t border-line px-1.5 pt-4 lg:justify-start">
        <Skeleton circle className="size-10" />
        <div className="hidden flex-1 lg:block">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-2 h-3 w-20" />
        </div>
      </div>
    )
  }

  return (
    <div className="mt-4 flex flex-col items-center gap-1 border-t border-line pt-3 lg:flex-row">
      <Link
        href={`/u/${viewer.username}`}
        className="flex min-w-0 items-center gap-3 rounded-2xl p-1.5 transition-colors hover:bg-surface-2 lg:flex-1"
      >
        <Avatar src={viewer.avatarUrl} name={viewer.displayName} seed={viewer.username} size="md" decorative />
        {/* Nom lu à toutes les tailles (visible seulement à partir de lg) : « Mon profil : Lina, @lina ». */}
        <span className="sr-only min-w-0 lg:not-sr-only lg:block">
          <span className="sr-only">Mon profil : </span>
          <span className="block truncate font-bold leading-tight text-ink">{viewer.displayName}</span>
          <span className="block truncate text-sm text-muted">@{viewer.username}</span>
        </span>
      </Link>
      <DropdownMenu
        label="Mon compte"
        align="start"
        items={[
          {
            label: 'Mon profil',
            icon: CircleUserRound,
            href: `/u/${viewer.username}`,
          },
          { label: 'Paramètres', icon: Settings, href: '/parametres' },
          { separator: true },
          {
            label: 'Se déconnecter',
            icon: LogOut,
            onSelect: () => signOutForm.current?.requestSubmit(),
          },
        ]}
      />
      <form ref={signOutForm} action={SIGN_OUT_ACTION} method="post" hidden />
    </div>
  )
}

/* ---------------------------------------------------------------------------
   Pied de page de la coquille (masqué sur les pages immersives)
--------------------------------------------------------------------------- */

function ShellFooter() {
  return (
    <footer data-shell-footer="" className="px-4 pb-6 md:px-6">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-1 border-t border-line pt-3 text-center">
        <LegalLinks className="[&_ul]:justify-center" />
      </div>
    </footer>
  )
}

/* ---------------------------------------------------------------------------
   Mobile : barre du haut + panneau « Mon espace »
--------------------------------------------------------------------------- */

function MobileTopBar({
  viewer,
  unreadNotifications,
  isModerator,
}: {
  viewer: ShellViewer | null
  unreadNotifications: number
  isModerator: boolean
}) {
  const [open, setOpen] = useState(false)
  const notificationsLabel =
    unreadNotifications > 0 ? `Notifications, ${countLabel('notifications', unreadNotifications)}` : 'Notifications'

  return (
    <header data-shell-mobile-bar="" className="glass sticky top-0 z-30 border-b border-line/70 pt-safe md:hidden">
      <div className="flex h-(--shell-topbar-h) items-center gap-1 pl-3 pr-2">
        <Link href="/fil" aria-label="Entre-Deux, aller au fil" className="mr-auto rounded-xl p-1">
          <Logo size="sm" decorative />
        </Link>
        <IconButton
          href="/notifications"
          icon={Bell}
          label={notificationsLabel}
          badge={unreadNotifications > 0 ? unreadNotifications : undefined}
          tooltip={false}
        />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label="Mon espace"
          className="flex size-11 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-95"
        >
          {viewer ? (
            <Avatar src={viewer.avatarUrl} name={viewer.displayName} seed={viewer.username} size="sm" decorative />
          ) : (
            <Skeleton circle className="size-8" />
          )}
        </button>
      </div>
      <AccountSheet
        open={open}
        onOpenChange={setOpen}
        viewer={viewer}
        unreadNotifications={unreadNotifications}
        isModerator={isModerator}
      />
    </header>
  )
}

function AccountSheet({
  open,
  onOpenChange,
  viewer,
  unreadNotifications,
  isModerator,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  viewer: ShellViewer | null
  unreadNotifications: number
  isModerator: boolean
}) {
  const links = [
    ...(viewer
      ? [
          {
            href: `/u/${viewer.username}`,
            label: 'Mon profil',
            icon: CircleUserRound,
            count: 0,
          },
        ]
      : []),
    { href: '/amis', label: 'Amis', icon: Smile, count: 0 },
    {
      href: '/notifications',
      label: 'Notifications',
      icon: Bell,
      count: unreadNotifications,
    },
    { href: '/parametres', label: 'Paramètres', icon: Settings, count: 0 },
    ...(isModerator ? [{ href: '/admin', label: 'Modération', icon: ShieldCheck, count: 0 }] : []),
  ]

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Mon espace">
      {viewer ? (
        <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <Avatar src={viewer.avatarUrl} name={viewer.displayName} seed={viewer.username} size="lg" decorative />
          <div className="min-w-0">
            <p className="truncate font-bold text-ink">{viewer.displayName}</p>
            <p className="truncate text-sm text-muted">@{viewer.username}</p>
          </div>
        </div>
      ) : null}
      <nav aria-label="Mon espace" className="mt-2">
        <ul className="flex flex-col">
          {links.map(({ href, label, icon: Icon, count }) => (
            <li key={href}>
              <Link
                href={href}
                onClick={() => onOpenChange(false)}
                className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold text-ink transition-colors hover:bg-surface-2"
              >
                <Icon className="size-5 text-muted" />
                {label}
                {count > 0 ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-auto inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-2 text-xs font-bold tabular-nums text-accent-ink"
                    >
                      {formatCount(count)}
                    </span>
                    <span className="sr-only">, {countLabel('notifications', count)}</span>
                  </>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-3 border-t border-line pt-4">
        <ThemeSwitch legend="Apparence" showLegend />
      </div>
      <form action={SIGN_OUT_ACTION} method="post" className="mt-5">
        <Button type="submit" variant="secondary" icon={LogOut} block>
          Se déconnecter
        </Button>
      </form>
      <LegalLinks className="mt-4 border-t border-line pt-2" />
    </Sheet>
  )
}

/* ---------------------------------------------------------------------------
   Mobile : barre d'onglets
--------------------------------------------------------------------------- */

function MobileTabBar({
  items,
  counts,
  username,
  activePath,
}: {
  items: NavItem[]
  counts: Counts
  username: string | null
  activePath?: string
}) {
  return (
    <nav
      data-shell-mobile-bar=""
      aria-label="Navigation principale"
      className="glass fixed inset-x-0 bottom-0 z-30 border-t border-line/70 pb-safe md:hidden"
    >
      <Suspense fallback={<TabBarList items={items} counts={counts} active={null} />}>
        {activePath !== undefined ? (
          <TabBarList items={items} counts={counts} active={activeNavKey(activePath, username)} />
        ) : (
          <ActiveTabBarList items={items} counts={counts} username={username} />
        )}
      </Suspense>
    </nav>
  )
}

function ActiveTabBarList({ items, counts, username }: { items: NavItem[]; counts: Counts; username: string | null }) {
  const pathname = usePathname()
  return <TabBarList items={items} counts={counts} active={activeNavKey(pathname, username)} />
}

/** Libellés courts de la barre du bas. */
const TAB_LABELS: Partial<Record<NavKey, string>> = { taff: 'Taff' }

function TabBarList({ items, counts, active }: { items: NavItem[]; counts: Counts; active: NavKey | null }) {
  const byKey = new Map(items.map((item) => [item.key, item]))
  const tab = (key: NavKey) => {
    const item = byKey.get(key)
    if (!item) return null
    const isActive = key === active
    const count = counts[key] ?? 0
    const Icon = item.icon
    return (
      <li key={key} className="flex">
        <Link
          href={item.href}
          aria-current={isActive ? 'page' : undefined}
          className="group flex flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] leading-none"
        >
          <span
            className={cn(
              'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-150',
              isActive ? 'bg-ink text-bg' : 'text-muted group-hover:text-ink',
            )}
          >
            <Icon className="size-[1.375rem]" strokeWidth={isActive ? 2.5 : 2} />
            {count > 0 ? (
              <span
                aria-hidden="true"
                className="absolute -top-1 right-1.5 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-accent px-1 text-[0.6875rem] font-bold leading-none tabular-nums text-accent-ink ring-2 ring-bg"
              >
                {formatCount(count)}
              </span>
            ) : null}
          </span>
          <span className={cn(isActive ? 'font-bold text-ink' : 'font-semibold text-muted')}>{TAB_LABELS[key] ?? item.label}</span>
          {count > 0 ? <span className="sr-only">, {countLabel(key, count)}</span> : null}
        </Link>
      </li>
    )
  }

  return (
    <ul className="mx-auto grid h-(--shell-tabbar-h) max-w-md grid-cols-5 px-1">
      {TAB_BAR_KEYS.before.map(tab)}
      <li className="flex justify-center">
        <Link href={COMPOSE_HREF} className="group -mt-4 flex flex-col items-center gap-1 text-[0.6875rem] leading-none">
          <span className="flex size-13 -rotate-6 items-center justify-center rounded-[35%] border-2 border-sticker-ink bg-accent text-accent-ink shadow-sticker transition-transform duration-200 ease-spring group-hover:rotate-0 group-active:scale-95">
            <Plus className="size-6" strokeWidth={2.75} />
          </span>
          <span className="font-semibold text-ink">Poster</span>
        </Link>
      </li>
      {TAB_BAR_KEYS.after.map(tab)}
    </ul>
  )
}
