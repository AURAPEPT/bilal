import 'server-only'

import { createServerClient } from '@supabase/ssr'
import { io } from 'next/cache'
import { cookies } from 'next/headers'
import type { Database } from '@/lib/database.types'
import { requireSupabaseEnv, supabaseCookieOptions } from './env'

/**
 * Client Supabase côté serveur (Server Components, Server Actions, Route Handlers),
 * authentifié par les cookies de la requête : toutes les requêtes passent par la RLS
 * avec l'identité de l'utilisateur connecté.
 *
 * - Créer un client PAR REQUÊTE (ne jamais le partager entre requêtes ni le mettre en cache).
 * - Lit `cookies()` : à appeler dans un composant placé sous un `<Suspense>`
 *   (cacheComponents), jamais dans une fonction `'use cache'`.
 * - Lève une erreur explicite si NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY manquent.
 */
export async function createClient() {
  const cookieStore = await cookies()
  // supabase-js lit l'horloge (Date.now) pour la session : avec le préchargement partiel,
  // cookies() peut se résoudre pendant un pré-rendu ; io() suspend alors le rendu ici
  // (node_modules/next/dist/docs/app/api-reference/functions/io.md).
  await io()
  const { url, anonKey } = requireSupabaseEnv()

  return createServerClient<Database>(url, anonKey, {
    cookieOptions: supabaseCookieOptions(),
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options)
          }
        } catch {
          // Appel depuis un Server Component : Next interdit d'y écrire des cookies.
          // Sans conséquence : src/proxy.ts rafraîchit la session à chaque requête.
        }
      },
    },
  })
}

export type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>
