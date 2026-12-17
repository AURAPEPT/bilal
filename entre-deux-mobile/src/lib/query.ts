/**
 * Cache des données (TanStack Query v5) : un QueryClient unique et les clés de requête.
 *
 * - Nouveaux essais limités : 2 au plus, jamais pour une erreur qui ne changera pas en
 *   réessayant (session expirée, droits, données invalides, code métier).
 * - Retour au premier plan = « focus » (AppState) : les écrans visibles se mettent à jour.
 * - Toutes les clés partent de `queryKeys` : on invalide ainsi par domaine
 *   (`queryClient.invalidateQueries({ queryKey: queryKeys.feed.all })`).
 */
import { focusManager, QueryClient } from '@tanstack/react-query'
import { AppState, Platform } from 'react-native'
import { errorCode } from '@/shared/errors'
import { ApiError } from './api'

const MAX_RETRIES = 2

/** Vrai si un nouvel essai a une chance de réussir (réseau, serveur). */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES) return false
  if (error instanceof ApiError) return error.retryable
  if (errorCode(error)) return false
  if (error && typeof error === 'object') {
    const status = Number((error as { status?: unknown }).status ?? (error as { statusCode?: unknown }).statusCode)
    if (Number.isFinite(status) && status >= 400 && status < 500 && status !== 408 && status !== 429) return false
    const code = (error as { code?: unknown }).code
    // Codes PostgREST/Postgres : PGRST116 (aucune ligne), 42501 (droits), 23xxx (contraintes)…
    if (typeof code === 'string' && /^(PGRST|42|23|22|P0)/.test(code)) return false
  }
  return true
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
      mutations: {
        retry: false,
      },
    },
  })
}

export const queryClient = createQueryClient()

/** Branche le « focus » de TanStack Query sur AppState (le web garde la visibilité de la page). */
function bindFocusToAppState() {
  if (Platform.OS === 'web') return
  focusManager.setEventListener((handleFocus) => {
    const subscription = AppState.addEventListener('change', (state) => handleFocus(state === 'active'))
    return () => subscription.remove()
  })
}

bindFocusToAppState()

/**
 * Clés de requête de toute l'appli. Chaque domaine a une racine `all` (pour invalider en bloc)
 * et des fabriques pour les requêtes précises. Les agents ajoutent leurs clés ICI, dans leur
 * domaine, plutôt que d'écrire des tableaux à la main dans les écrans.
 */
export const queryKeys = {
  me: {
    all: ['me'] as const,
    /** Profil de la personne connectée (`rpc('my_profile')`), lu par AuthProvider. */
    profile: (userId: string) => ['me', 'profile', userId] as const,
  },
  badges: {
    all: ['badges'] as const,
    notifications: (userId: string) => ['badges', 'notifications', userId] as const,
    messages: (userId: string) => ['badges', 'messages', userId] as const,
  },
  feed: {
    all: ['feed'] as const,
    list: (filters: Record<string, unknown> = {}) => ['feed', 'list', filters] as const,
  },
  posts: {
    all: ['posts'] as const,
    detail: (postId: string) => ['posts', 'detail', postId] as const,
    comments: (postId: string) => ['posts', 'comments', postId] as const,
  },
  offers: {
    all: ['offers'] as const,
    list: (filters: Record<string, unknown> = {}) => ['offers', 'list', filters] as const,
    detail: (offerId: string) => ['offers', 'detail', offerId] as const,
  },
  profiles: {
    all: ['profiles'] as const,
    byUsername: (username: string) => ['profiles', 'username', username] as const,
    usernameAvailable: (username: string) => ['profiles', 'username-available', username] as const,
  },
  friends: {
    all: ['friends'] as const,
    list: () => ['friends', 'list'] as const,
    requests: () => ['friends', 'requests'] as const,
  },
  conversations: {
    all: ['conversations'] as const,
    list: () => ['conversations', 'list'] as const,
    detail: (conversationId: string) => ['conversations', 'detail', conversationId] as const,
    messages: (conversationId: string) => ['conversations', 'messages', conversationId] as const,
  },
  communities: {
    all: ['communities'] as const,
    list: (filters: Record<string, unknown> = {}) => ['communities', 'list', filters] as const,
    detail: (slug: string) => ['communities', 'detail', slug] as const,
    members: (slug: string) => ['communities', 'members', slug] as const,
  },
  notifications: {
    all: ['notifications'] as const,
    list: () => ['notifications', 'list'] as const,
  },
  moderation: {
    all: ['moderation'] as const,
    mine: () => ['moderation', 'mine'] as const,
    blocked: () => ['moderation', 'blocked'] as const,
  },
} as const
