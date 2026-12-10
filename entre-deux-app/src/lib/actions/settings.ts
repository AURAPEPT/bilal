'use server'

import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { DELETE_ACCOUNT_MESSAGES, deleteAccountForUser, parseDeleteConfirmation } from '@/lib/account/delete'
import { getSessionUser } from '@/lib/auth'
import { humanizeError } from '@/lib/errors'
import { createClient } from '@/lib/supabase/server'

/*
 * Suppression définitive du compte (propriétaire : agent COMPTES ; ordre corrigé par le coordinateur
 * selon docs/handoff/BACKEND.md). La logique est partagée avec l'appli iPhone
 * (POST /api/v1/account/delete) dans src/lib/account/delete.ts : confirmation par le pseudo,
 * auth.admin.deleteUser, puis suppression des fichiers devenus orphelins.
 */

/**
 * Supprime définitivement le compte de la personne connectée. `confirmation` : son pseudo,
 * retapé. En cas de succès, le client ferme la session (POST /auth/deconnexion), affiche
 * l'au revoir et revient à l'accueil.
 */
export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  if (parseDeleteConfirmation(confirmation) === null) return fail(DELETE_ACCOUNT_MESSAGES.missingConfirmation)

  const user = await getSessionUser()
  if (!user) return fail(humanizeError('not_authenticated'))

  const result = await deleteAccountForUser({ user, confirmation, supabase: await createClient() })
  if (!result.ok) return fail(result.message)

  // Les cookies de session ne sont PAS effacés ici : modifier des cookies dans une Server
  // Action re-rend la page courante (/parametres), qui redirigerait vers /connexion. Le
  // client appelle ensuite POST /auth/deconnexion, puis revient à l'accueil.
  return ok()
}
