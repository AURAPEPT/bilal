// Propriétaire : MOBILE-SOCIAL
/**
 * Compteurs des pastilles (notifications non lues, conversations non lues), lus par
 * BadgesProvider (src/lib/badges.tsx).
 *
 * À IMPLÉMENTER par MOBILE-SOCIAL : requêtes TanStack Query (clés `queryKeys.badges.*`)
 * + abonnement Supabase Realtime (tables `notifications` et `messages`). Le socle renvoie 0
 * en attendant : les onglets et la cloche n'affichent donc aucune pastille.
 */
export type BadgeCounts = {
  /** Notifications non lues (cloche de l'en-tête). */
  notifications: number
  /** Conversations avec des messages non lus (onglet Messages). */
  messages: number
}

export function useBadgeCounts(_userId: string | null): BadgeCounts {
  return { notifications: 0, messages: 0 }
}
