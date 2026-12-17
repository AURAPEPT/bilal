/*
 * Coquille de l'espace connecté.
 *   import { Page, PageHeader, RightRail, RailSection, useShellBadges } from '@/components/shell'
 * AppShell est monté par src/app/(app)/layout.tsx : les pages n'utilisent que
 * Page / PageHeader / RightRail / RailSection (et useShellBadges si besoin).
 */
export { AppShell, useShellBadges, type AppShellProps, type ShellBadges, type ShellViewer } from './app-shell'
export { Page, type PageProps } from './page'
export { PageHeader, type PageHeaderProps } from './page-header'
export { RightRail, RailSection, type RailSectionProps, type RightRailProps } from './right-rail'
export { COMPOSE_HREF, activeNavKey, navItems, type NavItem, type NavKey } from './nav'
