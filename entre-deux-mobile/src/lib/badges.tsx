/**
 * Pastilles de l'appli (cloche des notifications, onglet Messages).
 *
 *   const { notifications, messages } = useBadges()
 *
 * Contrat stable pour les écrans et la coquille (onglets, en-tête). Les compteurs viennent de
 * `useBadgeCounts` (src/features/notifications/useBadgeCounts.ts, propriétaire MOBILE-SOCIAL),
 * qui renvoie 0 tant qu'il n'est pas implémenté.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useBadgeCounts, type BadgeCounts } from '@/features/notifications/useBadgeCounts'
import { useAuth } from './auth'

export type Badges = BadgeCounts

const ZERO: Badges = { notifications: 0, messages: 0 }

const BadgesContext = createContext<Badges>(ZERO)

export function BadgesProvider({ children }: { children: ReactNode }) {
  const { user, gate } = useAuth()
  const counts = useBadgeCounts(gate === 'app' ? (user?.id ?? null) : null)
  const value = useMemo<Badges>(
    () => ({
      notifications: Math.max(0, counts.notifications | 0),
      messages: Math.max(0, counts.messages | 0),
    }),
    [counts.notifications, counts.messages],
  )
  return <BadgesContext.Provider value={value}>{children}</BadgesContext.Provider>
}

/** Compteurs non lus (0 hors connexion, ou sans BadgesProvider). */
export function useBadges(): Badges {
  return useContext(BadgesContext)
}
