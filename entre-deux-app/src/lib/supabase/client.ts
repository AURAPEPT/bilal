import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/lib/database.types'
import { requireSupabaseEnv, supabaseCookieOptions } from './env'

function makeClient() {
  const { url, anonKey } = requireSupabaseEnv()
  return createBrowserClient<Database>(url, anonKey, { cookieOptions: supabaseCookieOptions() })
}

export type SupabaseBrowserClient = ReturnType<typeof makeClient>

let browserClient: SupabaseBrowserClient | undefined

/**
 * Client Supabase du navigateur (composants `'use client'` : upload Storage, Realtime).
 * Singleton : un seul client (et une seule connexion Realtime) par onglet.
 * Uniquement la clé publique (anon) : la RLS s'applique avec la session de l'utilisateur.
 * Lève une erreur explicite si NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY manquent.
 */
export function createClient(): SupabaseBrowserClient {
  browserClient ??= makeClient()
  return browserClient
}
