import {
  Bell,
  BriefcaseBusiness,
  CircleUserRound,
  House,
  MessageCircle,
  Settings,
  ShieldCheck,
  Smile,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'

export type NavKey = 'fil' | 'taff' | 'messages' | 'groupes' | 'amis' | 'notifications' | 'profil' | 'parametres' | 'admin'

export type NavItem = {
  key: NavKey
  label: string
  href: string
  icon: LucideIcon
}

/** Adresse du bouton « Poster » (le fil ouvre le composeur avec ?compose=1). */
export const COMPOSE_HREF = '/fil?compose=1'

/** Lien « Modération » (file des signalements), réservé aux modérateurs. */
export const MODERATION_ITEM: NavItem = { key: 'admin', label: 'Modération', href: '/admin', icon: ShieldCheck }

/** Navigation principale, dans l'ordre de la barre latérale (desktop). */
export function navItems(username: string | null, isModerator = false): NavItem[] {
  const items: NavItem[] = [
    { key: 'fil', label: 'Fil', href: '/fil', icon: House },
    { key: 'taff', label: 'Bons plans', href: '/taff', icon: BriefcaseBusiness },
    { key: 'messages', label: 'Messages', href: '/messages', icon: MessageCircle },
    { key: 'groupes', label: 'Groupes', href: '/groupes', icon: UsersRound },
    { key: 'amis', label: 'Amis', href: '/amis', icon: Smile },
    { key: 'notifications', label: 'Notifications', href: '/notifications', icon: Bell },
  ]
  if (username) items.push({ key: 'profil', label: 'Profil', href: `/u/${username}`, icon: CircleUserRound })
  items.push({ key: 'parametres', label: 'Paramètres', href: '/parametres', icon: Settings })
  if (isModerator) items.push(MODERATION_ITEM)
  return items
}

/** Onglets de la barre du bas (mobile), de part et d'autre du bouton « Poster ». */
export const TAB_BAR_KEYS = {
  before: ['fil', 'taff'],
  after: ['messages', 'groupes'],
} as const satisfies Record<string, NavKey[]>

function under(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`)
}

/** Rubrique active pour un chemin donné (le fil reste actif sur /post/…). */
export function activeNavKey(pathname: string, username: string | null): NavKey | null {
  if (under(pathname, '/fil') || under(pathname, '/post')) return 'fil'
  if (under(pathname, '/taff')) return 'taff'
  if (under(pathname, '/messages')) return 'messages'
  if (under(pathname, '/groupes')) return 'groupes'
  if (under(pathname, '/amis')) return 'amis'
  if (under(pathname, '/notifications')) return 'notifications'
  if (under(pathname, '/parametres')) return 'parametres'
  if (under(pathname, '/admin')) return 'admin'
  if (username && pathname === `/u/${username}`) return 'profil'
  return null
}

/** « 3 » → « 3 », 140 → « 99+ ». */
export function formatCount(count: number) {
  return count > 99 ? '99+' : String(count)
}
