/**
 * Données de « Premiers pas » pour la personne connectée :
 * - photo : `useAuth().profile.avatar_path` (déjà chargé) ;
 * - post, groupe, pote : trois petites requêtes Supabase en `count` sans lignes
 *   (`head: true`), soumises à la RLS, filtrées sur son propre identifiant ;
 * - candidature : `useSuivi()` (API publique de Mon suivi, lecture seule, sur le téléphone).
 * Préférences de la carte (« Masquer », bravo déjà vu) : AsyncStorage, une clé par compte.
 * Propriétaire : CROISSANCE.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSuivi } from '@/features/suivi/useSuivi'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { DEFAULT_PREFS, FIRST_STEPS_KEY_PREFIX, firstStepsKey, firstStepsProgress, parsePrefs, type FirstStepsPrefs, type FirstStepsProgress } from './firstSteps'
import { croissanceKeys } from './keys'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type FirstStepsCounts = { posts: number; groups: number; friends: number }

/** Trois comptages en parallèle ; une erreur fait échouer la requête (la carte reste cachée). */
export async function fetchFirstStepsCounts(userId: string): Promise<FirstStepsCounts> {
  if (!UUID_PATTERN.test(userId)) throw new Error('identifiant invalide')
  const [posts, groups, friends] = await Promise.all([
    supabase.from('posts').select('id', { count: 'exact', head: true }).eq('author_id', userId),
    supabase.from('community_members').select('community_id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'active'),
    supabase
      .from('friendships')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'accepted')
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
  ])
  for (const result of [posts, groups, friends]) if (result.error) throw result.error
  return { posts: posts.count ?? 0, groups: groups.count ?? 0, friends: friends.count ?? 0 }
}

/**
 * Efface les préférences de « Premiers pas » : d'un compte, ou de tous les comptes de l'appareil
 * sans argument. Pour la suppression du compte (app/parametres/compte.tsx, à brancher par
 * l'intégrateur). Ne lève jamais d'erreur.
 */
export async function clearFirstStepsPrefs(userId?: string): Promise<void> {
  try {
    if (userId) {
      await AsyncStorage.removeItem(firstStepsKey(userId))
      return
    }
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(FIRST_STEPS_KEY_PREFIX))
    if (keys.length > 0) await AsyncStorage.multiRemove(keys)
  } catch {
    // Rien à faire : la clé ne contient que trois cases à cocher.
  }
}

export type FirstStepsState = {
  /** Faux tant que les comptages, le suivi ou les préférences ne sont pas lus (rien à afficher). */
  ready: boolean
  progress: FirstStepsProgress | null
  prefs: FirstStepsPrefs
  savePrefs: (patch: Partial<FirstStepsPrefs>) => void
  /** Relit les comptages (retour sur le fil). */
  refresh: () => void
}

export function useFirstSteps(): FirstStepsState {
  const { user, profile } = useAuth()
  const userId = user?.id ?? null
  const suivi = useSuivi()

  const counts = useQuery({
    queryKey: croissanceKeys.firstSteps(userId ?? 'aucun'),
    queryFn: () => fetchFirstStepsCounts(userId ?? ''),
    enabled: userId !== null,
  })

  const [prefsState, setPrefsState] = useState<{ userId: string | null; prefs: FirstStepsPrefs; loaded: boolean }>({
    userId: null,
    prefs: DEFAULT_PREFS,
    loaded: false,
  })

  useEffect(() => {
    if (!userId) return
    let active = true
    AsyncStorage.getItem(firstStepsKey(userId))
      .then((raw) => parsePrefs(raw))
      .catch(() => DEFAULT_PREFS)
      .then((prefs) => {
        if (active) setPrefsState({ userId, prefs, loaded: true })
      })
    return () => {
      active = false
    }
  }, [userId])

  const prefsLoaded = prefsState.loaded && prefsState.userId === userId
  const prefs = prefsLoaded ? prefsState.prefs : DEFAULT_PREFS

  const savePrefs = useCallback(
    (patch: Partial<FirstStepsPrefs>) => {
      if (!userId) return
      const next = { ...prefs, ...patch }
      setPrefsState({ userId, prefs: next, loaded: true })
      AsyncStorage.setItem(firstStepsKey(userId), JSON.stringify(next)).catch(() => undefined)
    },
    [userId, prefs],
  )

  const progress = useMemo(() => {
    if (!counts.data || !suivi.ready) return null
    return firstStepsProgress({
      hasAvatar: Boolean(profile?.avatar_path),
      ...counts.data,
      applications: suivi.data.applications.length,
    })
  }, [counts.data, suivi.ready, suivi.data.applications.length, profile?.avatar_path])

  const { refetch } = counts
  const refresh = useCallback(() => {
    if (userId) refetch().catch(() => undefined)
  }, [refetch, userId])

  return { ready: progress !== null && prefsLoaded, progress, prefs, savePrefs, refresh }
}
