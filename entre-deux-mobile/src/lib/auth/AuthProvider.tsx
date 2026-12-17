/**
 * Session et profil de la personne connectée, pour toute l'appli.
 *
 *   const { gate, session, user, profile, isSuspended, refreshProfile, signOut } = useAuth()
 *
 * - Session : `supabase.auth.getSession()` au démarrage, puis `onAuthStateChange`.
 * - Profil : `rpc('my_profile')` via TanStack Query (clé `queryKeys.me.profile(userId)`) ;
 *   après une modification du profil, appeler `refreshProfile()` (ou invalider cette clé).
 * - `gate` : espace à afficher (voir gate.ts), lu par app/_layout.tsx.
 * - Activité du jour (POST /api/v1/activity) envoyée pour un membre inscrit, au démarrage et
 *   au retour au premier plan, au plus une fois par jour.
 * - `signOut()` : déconnexion de CET appareil (`scope: 'local'`), cache vidé.
 *
 * Doit être placé sous QueryClientProvider.
 */
import type { Session, User } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'
import { recordActivityOncePerDay } from '../activity'
import { api } from '../api'
import { queryKeys } from '../query'
import { supabase } from '../supabase'
import { resolveGate, type AuthStatus, type Gate, type ProfileState } from './gate'
import { forgetGoogleAccount } from './google'
import { fetchMyProfile, isSuspended as computeSuspended, type MyProfile } from './profile'

export type AuthContextValue = {
  /** Espace à afficher : `loading`, `auth`, `onboarding`, `app` ou `error`. */
  gate: Gate
  status: AuthStatus
  session: Session | null
  user: User | null
  /** Profil (`my_profile`), null tant qu'il n'est pas lu ou sans session. */
  profile: MyProfile | null
  /** Vrai si le compte est suspendu en ce moment (publier, commenter, écrire sont refusés). */
  isSuspended: boolean
  /** Relit le profil ; renvoie la nouvelle valeur. */
  refreshProfile: () => Promise<MyProfile | null>
  /** Déconnexion de cet appareil. */
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [session, setSession] = useState<Session | null>(null)

  useEffect(() => {
    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session)
        setStatus(data.session ? 'signed-in' : 'signed-out')
      })
      .catch(() => {
        if (active) setStatus('signed-out')
      })
    // Ne jamais appeler Supabase DANS ce rappel (risque de blocage, doc supabase-js) : on ne fait
    // que mettre l'état à jour.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!active) return
      setSession(next)
      setStatus(next ? 'signed-in' : 'signed-out')
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id ?? null

  const profileQuery = useQuery({
    queryKey: queryKeys.me.profile(userId ?? 'anonyme'),
    queryFn: fetchMyProfile,
    enabled: userId !== null,
    staleTime: 60_000,
  })

  const profileState: ProfileState = useMemo(() => {
    if (!userId) return { status: 'loading' }
    if (profileQuery.data !== undefined) return { status: 'ready', profile: profileQuery.data }
    if (profileQuery.isError) return { status: 'error' }
    return { status: 'loading' }
  }, [userId, profileQuery.data, profileQuery.isError])

  const gate = resolveGate(status, profileState)
  const profile = profileState.status === 'ready' ? profileState.profile : null

  // Activité du jour : membre inscrit, au démarrage et à chaque retour au premier plan.
  useEffect(() => {
    if (gate !== 'app' || !userId) return
    const record = () => {
      recordActivityOncePerDay(userId, { record: () => api.recordActivity() }).catch(() => {})
    }
    record()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') record()
    })
    return () => subscription.remove()
  }, [gate, userId])

  const refreshProfile = useCallback(async () => {
    if (!userId) return null
    const result = await profileQuery.refetch()
    return result.data ?? null
  }, [userId, profileQuery])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
    await forgetGoogleAccount()
    queryClient.clear()
  }, [queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({
      gate,
      status,
      session,
      user: session?.user ?? null,
      profile,
      isSuspended: computeSuspended(profile),
      refreshProfile,
      signOut,
    }),
    [gate, status, session, profile, refreshProfile, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth() doit être utilisé sous <AuthProvider>.')
  return value
}
