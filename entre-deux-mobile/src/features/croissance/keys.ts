/**
 * Clés de requête de CROISSANCE, sous la racine `queryKeys.me` (données de la personne
 * connectée) : invalider `queryKeys.me.all` les rafraîchit aussi.
 */
import { queryKeys } from '@/lib/query'

export const croissanceKeys = {
  firstSteps: (userId: string) => [...queryKeys.me.all, 'premiers-pas', userId] as const,
}
