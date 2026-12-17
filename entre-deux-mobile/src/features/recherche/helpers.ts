/**
 * « Qui peut m'aider ? » (« Coups de pouce », migration 9) : membres qui proposent leur aide sur
 * un sujet, éventuellement dans une ville, comme `searchHelpers` du site
 * (src/lib/profiles/queries.ts). Requête directe avec la session (RLS : membres bloqués et
 * comptes non inscrits masqués) ; index GIN sur profiles.help_topics (`cs`, contient).
 * Propriétaire : COMMU (v1.1).
 */
import { avatarUrl } from '@/lib/avatar'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { HELPER_SEARCH_LIMIT, isHelpTopic, sortHelpTopics, type HelpTopic, type HelperResult } from '@/shared/profiles/types'
import { escapeLike, normalizeSearchQuery } from './search'

export const helperKeys = {
  search: (topic: HelpTopic, city: string) => [...queryKeys.profiles.all, 'helpers', topic, city] as const,
}

/** Sujet lu dans un paramètre d'adresse (`?sujet=cv`), ou null. */
export function topicFromParam(value: string | string[] | undefined): HelpTopic | null {
  const raw = Array.isArray(value) ? value[0] : value
  return isHelpTopic(raw) ? raw : null
}

type HelperRow = {
  id: string
  username: string
  display_name: string
  avatar_path: string | null
  job_search: string | null
  city: string | null
  help_topics: string[] | null
}

/** Ligne `profiles` → HelperResult (fonction pure, testée). */
export function toHelper(row: HelperRow): HelperResult {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: avatarUrl(row.avatar_path),
    job_search: row.job_search,
    city: row.city,
    help_topics: sortHelpTopics(row.help_topics),
  }
}

const HELPER_COLUMNS = 'id, username, display_name, avatar_path, job_search, city, help_topics'

/** Membres qui peuvent aider sur `topic` (ville : début du nom, casse ignorée), hors soi-même. */
export async function searchHelpers(topic: HelpTopic, rawCity: string, viewerId: string): Promise<HelperResult[]> {
  const city = normalizeSearchQuery(rawCity)
  let query = supabase
    .from('profiles')
    .select(HELPER_COLUMNS)
    .contains('help_topics', [topic])
    .not('onboarded_at', 'is', null)
    .neq('id', viewerId)
  if (city) query = query.ilike('city', `${escapeLike(city)}%`)
  const { data, error } = await query.order('updated_at', { ascending: false }).order('id', { ascending: true }).limit(HELPER_SEARCH_LIMIT)
  if (error) throw error
  return (data ?? []).map(toHelper)
}
