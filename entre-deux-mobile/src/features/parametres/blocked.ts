// Propriétaire : MOBILE-SOCIAL
/**
 * Comptes bloqués : `rpc('my_blocked_members')` (seulement les blocages que j'ai faits) et
 * `rpc('unblock_user')`, comme blocked-list et unblockUser du site.
 */
import { useQuery } from '@tanstack/react-query'
import { queryKeys } from '@/lib/query'
import { supabase } from '@/lib/supabase'
import { humanizeError } from '@/shared/errors'
import type { ActionResult } from '@/features/messages/api'
import { isUuid } from '@/features/messages/realtime'

export type BlockedMember = {
  id: string
  username: string
  display_name: string
  avatar_path: string | null
  blocked_at: string
}

export async function fetchBlockedMembers(): Promise<BlockedMember[]> {
  const { data, error } = await supabase.rpc('my_blocked_members')
  if (error) throw error
  return (data ?? []).map((row) => ({
    id: row.blocked_id,
    username: row.username,
    display_name: row.display_name,
    avatar_path: row.avatar_path,
    blocked_at: row.created_at,
  }))
}

export async function unblockMember(userId: string): Promise<ActionResult> {
  if (!isUuid(userId)) return { ok: false, error: humanizeError('not_found') }
  const { error } = await supabase.rpc('unblock_user', { target: userId })
  if (error) return { ok: false, error: humanizeError(error) }
  return { ok: true, data: undefined }
}

export function useBlockedMembers() {
  return useQuery({ queryKey: queryKeys.moderation.blocked(), queryFn: fetchBlockedMembers })
}

const blockedDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

export function blockedSince(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : `bloqué·e depuis le ${blockedDate.format(date)}`
}
