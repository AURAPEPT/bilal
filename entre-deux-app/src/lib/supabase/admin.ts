import 'server-only'

import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { requireSupabaseEnv } from './env'

/**
 * Client Supabase « service_role » : CONTOURNE LA RLS. Serveur uniquement.
 *
 * À réserver aux opérations impossibles avec la session de l'utilisateur, APRÈS avoir
 * vérifié l'identité et les droits de l'appelant (getSessionUser / is_moderator()) :
 * - suppression de compte : auth.admin.deleteUser(id) + suppression de ses fichiers Storage ;
 * - insertion d'une notice publique (table public_notices, formulaire /signaler) ;
 * - nettoyage des fichiers d'un contenu retiré par la modération ;
 * - lecture de l'identité des modérateurs (reports.resolved_by, moderation_actions.moderator_id).
 * Une décision de modération prise avec ce client doit nommer `moderator_id` (sinon
 * `invalid_moderator`) ; préférer l'insertion dans moderation_actions avec le client de
 * l'utilisateur (src/lib/supabase/server.ts), contrôlée par la RLS.
 *
 * Jamais de session persistée : chaque appel crée un client sans état.
 */
export function createAdminClient() {
  const { url } = requireSupabaseEnv()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY manque : ajoute-la aux variables d’environnement du serveur ' +
        '(.env.local en local, réglages du projet sur Vercel). Elle ne doit jamais être préfixée par NEXT_PUBLIC_.',
    )
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

export type SupabaseAdminClient = ReturnType<typeof createAdminClient>
