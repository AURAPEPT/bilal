// Propriétaire : MOBILE-SOCIAL
/**
 * Clés de requête de la messagerie (sous-clés des racines de `queryKeys`, src/lib/query.ts).
 * Invalider `queryKeys.conversations.all` rafraîchit la liste, les conversations et leurs messages.
 */
import { queryKeys } from '@/lib/query'

export const messageKeys = {
  all: queryKeys.conversations.all,
  /** Liste des conversations (useInfiniteQuery, pages par décalage dans la liste triée). */
  inbox: () => queryKeys.conversations.list(),
  /** En-tête d'une conversation (membres, droits d'écriture, blocage). */
  detail: (conversationId: string) => queryKeys.conversations.detail(conversationId),
  /** Messages les plus récents à l'ouverture (le fil local gère ensuite l'historique). */
  latest: (conversationId: string) => queryKeys.conversations.messages(conversationId),
  /** Pastille : conversations non lues. */
  unread: (userId: string) => queryKeys.badges.messages(userId),
} as const
