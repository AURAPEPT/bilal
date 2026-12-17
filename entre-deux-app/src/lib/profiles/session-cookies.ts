import 'server-only'

import { cookies } from 'next/headers'

/**
 * Efface les cookies de session Supabase (`sb-…`, y compris les morceaux `.0`, `.1` et le
 * vérificateur PKCE) de la réponse en cours. Filet de sécurité quand signOut() échoue
 * (réseau) ou après la suppression d'un compte. Route Handler ou Server Action uniquement.
 */
export async function clearSupabaseCookies(): Promise<void> {
  const store = await cookies()
  for (const { name } of store.getAll()) {
    if (name.startsWith('sb-')) store.delete(name)
  }
}
