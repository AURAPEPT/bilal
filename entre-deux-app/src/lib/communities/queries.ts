import 'server-only'

import { cache } from 'react'
import { getSessionUser } from '@/lib/auth'
import { avatarUrl } from '@/lib/media/avatar'
import { createClient } from '@/lib/supabase/server'
import {
  COMMUNITY_SLUG_PATTERN,
  DISCOVER_PAGE_SIZE,
  MEMBERS_PAGE_MAX,
  MEMBERS_PAGE_SIZE,
  MY_COMMUNITIES_MAX,
  type CommunityMemberView,
  type CommunityMembersPage,
  type CommunityRole,
  type CommunitySummary,
  type MembershipStatus,
} from './types'

/*
 * Lectures des groupes (propriétaire : agent MESSAGES). Client serveur de l'utilisateur
 * (RLS) : les groupes sont lisibles par tout membre connecté ; la liste des membres
 * seulement par les membres actifs (et sa propre ligne). Jamais de 'use cache' ici :
 * tout dépend de l'utilisateur.
 */

const COMMUNITY_COLUMNS = 'id, slug, name, description, visibility, member_count, created_at'

type CommunityRow = Omit<CommunitySummary, 'my_status' | 'my_role'>

type MembershipRow = { community_id: string; status: MembershipStatus; role: CommunityRole }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isCommunityId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function isCommunitySlug(value: unknown): value is string {
  return typeof value === 'string' && COMMUNITY_SLUG_PATTERN.test(value)
}

function withMembership(row: CommunityRow, membership: MembershipRow | undefined): CommunitySummary {
  return {
    ...row,
    my_status: membership?.status ?? null,
    my_role: membership?.status === 'active' ? membership.role : null,
  }
}

/** Échappe les jokers de ILIKE (%, _ et \). */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`)
}

/** Mes groupes (actifs et demandes en attente), du plus récent au plus ancien. */
export async function listMyCommunities(): Promise<CommunitySummary[]> {
  const user = await getSessionUser()
  if (!user) return []
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('community_members')
    .select(`community_id, status, role, community:communities!inner(${COMMUNITY_COLUMNS})`)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(MY_COMMUNITIES_MAX)
  if (error) throw new Error(`Lecture de tes groupes impossible : ${error.message}`)
  const rows = (data ?? []) as unknown as (MembershipRow & { community: CommunityRow | null })[]
  return rows.flatMap((row) => (row.community ? [withMembership(row.community, row)] : []))
}

/** Groupes publics à découvrir (recherche par nom), les plus suivis d'abord. */
export async function discoverCommunities(opts: { query?: string; limit?: number } = {}): Promise<CommunitySummary[]> {
  const user = await getSessionUser()
  if (!user) return []
  const supabase = await createClient()
  const limit = Math.min(Math.max(1, Math.trunc(opts.limit ?? DISCOVER_PAGE_SIZE)), 50)
  const query = (opts.query ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 60)

  let request = supabase.from('communities').select(COMMUNITY_COLUMNS).eq('visibility', 'public')
  if (query) request = request.ilike('name', `%${escapeLike(query)}%`)
  const [{ data, error }, memberships] = await Promise.all([
    request.order('member_count', { ascending: false }).order('created_at', { ascending: false }).limit(limit),
    supabase.from('community_members').select('community_id, status, role').eq('user_id', user.id).limit(MY_COMMUNITIES_MAX),
  ])
  if (error) throw new Error(`Lecture des groupes impossible : ${error.message}`)
  const mine = new Map(((memberships.data ?? []) as MembershipRow[]).map((m) => [m.community_id, m]))
  return ((data ?? []) as CommunityRow[]).map((row) => withMembership(row, mine.get(row.id)))
}

/** Un groupe par son adresse, avec ma situation (null s'il n'existe pas). Mémoïsé par requête. */
export const getCommunityBySlug = cache(async (slug: string): Promise<CommunitySummary | null> => {
  if (!isCommunitySlug(slug)) return null
  const user = await getSessionUser()
  if (!user) return null
  const supabase = await createClient()
  const { data, error } = await supabase.from('communities').select(COMMUNITY_COLUMNS).eq('slug', slug).maybeSingle()
  if (error) throw new Error(`Lecture du groupe impossible : ${error.message}`)
  if (!data) return null
  const row = data as CommunityRow
  const { data: membership } = await supabase
    .from('community_members')
    .select('community_id, status, role')
    .eq('community_id', row.id)
    .eq('user_id', user.id)
    .maybeSingle()
  return withMembership(row, (membership as MembershipRow | null) ?? undefined)
})

/**
 * Membres actifs (ou demandes en attente) d'un groupe : propriétaire, admins puis membres,
 * par ancienneté. Vide si l'on n'est pas membre actif (RLS).
 */
export async function listCommunityMembers(
  communityId: string,
  opts: { status?: MembershipStatus; offset?: number; limit?: number } = {},
): Promise<CommunityMembersPage> {
  if (!isCommunityId(communityId)) return { members: [], hasMore: false }
  const limit = Math.min(Math.max(1, Math.trunc(opts.limit ?? MEMBERS_PAGE_SIZE)), MEMBERS_PAGE_MAX)
  const offset = Math.min(Math.max(0, Math.trunc(opts.offset ?? 0)), 10_000)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('community_members')
    .select('user_id, role, status, created_at, profile:profiles(id, username, display_name, avatar_path)')
    .eq('community_id', communityId)
    .eq('status', opts.status ?? 'active')
    .order('role', { ascending: true })
    .order('created_at', { ascending: true })
    .order('user_id', { ascending: true })
    .range(offset, offset + limit)
  if (error) throw new Error(`Lecture des membres impossible : ${error.message}`)
  type Row = Omit<CommunityMemberView, 'profile'> & {
    profile: { id: string; username: string; display_name: string; avatar_path: string | null } | null
  }
  const rows = (data ?? []) as unknown as Row[]
  return {
    hasMore: rows.length > limit,
    members: rows.slice(0, limit).map((row) => ({
      user_id: row.user_id,
      role: row.role,
      status: row.status,
      created_at: row.created_at,
      profile: row.profile
        ? {
            id: row.profile.id,
            username: row.profile.username,
            display_name: row.profile.display_name,
            avatar_url: avatarUrl(row.profile.avatar_path),
          }
        : null,
    })),
  }
}

/** Nombre de demandes en attente (owner/admin ; 0 sinon, RLS). */
export async function countPendingRequests(communityId: string): Promise<number> {
  if (!isCommunityId(communityId)) return 0
  const supabase = await createClient()
  const { count } = await supabase
    .from('community_members')
    .select('user_id', { count: 'exact', head: true })
    .eq('community_id', communityId)
    .eq('status', 'pending')
  return count ?? 0
}
