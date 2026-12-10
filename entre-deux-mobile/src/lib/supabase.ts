/**
 * Client Supabase UNIQUE de l'appli, typé avec le schéma de la base (src/shared/database.types.ts).
 *
 *   import { supabase } from '@/lib/supabase'
 *   const { data, error } = await supabase.from('posts').select('…')
 *
 * - Même projet Supabase que le site : mêmes comptes, mêmes règles RLS.
 * - Session : chiffrée (LargeSecureStore) sur iPhone, `localStorage` sur le web (tests).
 * - `detectSessionInUrl: false` : pas de session lue dans une URL (pas de lien magique).
 * - Rafraîchissement du jeton arrêté quand l'appli passe en arrière-plan (AppState), comme le
 *   recommande la doc Supabase : https://supabase.com/docs/reference/javascript/auth-startautorefresh
 *
 * Ne jamais lire directement les colonnes réservées de `profiles` (dates d'attestation,
 * suspension) : passer par `rpc('my_profile')` (voir src/lib/auth/profile.ts).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { AppState, Platform } from 'react-native'
import type { Database } from '@/shared/database.types'
import { envResult } from './env'
import { LargeSecureStore } from './secure-storage'

export type TypedSupabaseClient = SupabaseClient<Database>

/**
 * Adresse utilisée seulement si la configuration est invalide : dans ce cas app/_layout.tsx
 * affiche l'écran d'erreur et aucun écran n'appelle Supabase (`.invalid` ne se résout jamais).
 */
const UNCONFIGURED_URL = 'https://configuration-manquante.invalid'

function createAppClient(): TypedSupabaseClient {
  const isWeb = Platform.OS === 'web'
  const webStorage = isWeb && typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : undefined
  return createClient<Database>(
    envResult.ok ? envResult.env.supabaseUrl : UNCONFIGURED_URL,
    envResult.ok ? envResult.env.supabaseAnonKey : 'configuration-manquante',
    {
      auth: {
        storage: isWeb ? webStorage : new LargeSecureStore(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    },
  )
}

export const supabase: TypedSupabaseClient = createAppClient()

/** Démarre/arrête le rafraîchissement du jeton selon le premier plan. Enregistré une seule fois. */
function bindAutoRefreshToAppState() {
  if (Platform.OS === 'web' || !envResult.ok) return
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh()
    else supabase.auth.stopAutoRefresh()
  })
}

bindAutoRefreshToAppState()
