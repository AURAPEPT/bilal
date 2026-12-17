// Propriétaire : MOBILE-SOCIAL
import { describe, expect, it } from '@jest/globals'
import type { ConversationSummary } from '@/shared/messages/types'
import {
  applyIncomingMessage,
  countUnreadMemberships,
  filterConversations,
  flattenInbox,
  markReadInInbox,
  pageOfMemberships,
  previewText,
  removeFromInbox,
  sortMemberships,
  type InboxData,
  type MembershipRow,
} from '../inbox'
import type { RealtimeMessageRow } from '../realtime'

const ME = '11111111-1111-4111-8111-111111111111'
const LINA = '22222222-2222-4222-8222-222222222222'
const SAM = '55555555-5555-4555-8555-555555555555'

function membership(id: string, extra: Partial<NonNullable<MembershipRow['conversation']>> = {}, lastRead: string | null = null): MembershipRow {
  return {
    conversation_id: id,
    last_read_at: lastRead,
    conversation: { id, is_group: false, title: null, last_message_at: null, created_at: '2026-12-01T10:00:00Z', created_by: ME, ...extra },
  }
}

function conversation(id: string, extra: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id,
    is_group: false,
    title: 'Lina Haddad',
    last_message_at: '2026-12-10T09:00:00Z',
    created_at: '2026-12-01T10:00:00Z',
    unread: false,
    others: [{ user_id: LINA, role: 'member', profile: { id: LINA, username: 'lina', display_name: 'Lina Haddad', avatar_url: null } }],
    member_count: 2,
    last_message: { id: `${id}-last`, sender_id: LINA, body: 'Salut', has_media: false, created_at: '2026-12-10T09:00:00Z' },
    ...extra,
  }
}

function row(conversationId: string, sender: string, at: string, id = 'new'): RealtimeMessageRow {
  return { id, conversation_id: conversationId, sender_id: sender, body: 'Nouveau', media_path: null, media_kind: null, created_at: at }
}

const inbox = (...pages: ConversationSummary[][]): InboxData => ({
  pages: pages.map((conversations, i) => ({ conversations, hasMore: i < pages.length - 1, nextOffset: (i + 1) * 20 })),
  pageParams: pages.map((_, i) => i * 20),
})

describe('regroupement et tri des conversations', () => {
  it('trie par dernier message (sinon création) et masque une conversation privée vide ouverte par l’autre', () => {
    const rows = [
      membership('a', { last_message_at: '2026-12-09T10:00:00Z' }),
      membership('b', { last_message_at: '2026-12-10T10:00:00Z' }),
      membership('c', { created_at: '2026-12-10T11:00:00Z' }), // vide, créée par moi : visible
      membership('d', { created_by: LINA }), // vide, ouverte par Lina : masquée
      membership('e', { is_group: true, created_by: LINA, created_at: '2026-12-08T10:00:00Z' }), // groupe vide : visible
      { conversation_id: 'f', last_read_at: null, conversation: null }, // conversation illisible
    ]
    expect(sortMemberships(rows, ME).map((r) => r.conversation_id)).toEqual(['c', 'b', 'a', 'e'])
  })

  it('pagination par décalage dans la liste triée', () => {
    const rows = ['1', '2', '3'].map((n) => membership(n, { last_message_at: `2026-12-0${n}T10:00:00Z` }))
    expect(pageOfMemberships(rows, ME, 0, 2)).toMatchObject({ hasMore: true })
    expect(pageOfMemberships(rows, ME, 0, 2).page.map((r) => r.conversation_id)).toEqual(['3', '2'])
    expect(pageOfMemberships(rows, ME, 2, 2)).toMatchObject({ hasMore: false })
  })

  it('flattenInbox retire les doublons entre pages', () => {
    const data = inbox([conversation('a'), conversation('b')], [conversation('b'), conversation('c')])
    expect(flattenInbox(data).map((c) => c.id)).toEqual(['a', 'b', 'c'])
    expect(flattenInbox(undefined)).toEqual([])
  })
})

describe('non lus', () => {
  it('compte les conversations dont le dernier message est après ma lecture', () => {
    expect(
      countUnreadMemberships([
        { last_read_at: null, last_message_at: '2026-12-10T10:00:00Z' },
        { last_read_at: '2026-12-10T11:00:00Z', last_message_at: '2026-12-10T10:00:00Z' },
        { last_read_at: '2026-12-10T09:00:00Z', last_message_at: '2026-12-10T10:00:00Z' },
        { last_read_at: null, last_message_at: null },
      ]),
    ).toBe(2)
  })

  it('applyIncomingMessage : aperçu, non lu, et remontée en tête', () => {
    const data = inbox([conversation('a', { last_message_at: '2026-12-10T12:00:00Z' }), conversation('b')], [conversation('c')])
    const { data: next, known } = applyIncomingMessage(data, row('c', LINA, '2026-12-10T13:00:00Z'), ME)
    expect(known).toBe(true)
    const list = flattenInbox(next)
    expect(list.map((c) => c.id)).toEqual(['c', 'a', 'b'])
    expect(list[0]).toMatchObject({ unread: true, last_message: { id: 'new', body: 'Nouveau' } })
  })

  it('mon propre message ou la conversation ouverte ne deviennent pas non lus', () => {
    const data = inbox([conversation('a')])
    expect(flattenInbox(applyIncomingMessage(data, row('a', ME, '2026-12-10T13:00:00Z'), ME).data)[0].unread).toBe(false)
    expect(flattenInbox(applyIncomingMessage(data, row('a', LINA, '2026-12-10T13:00:00Z'), ME, 'a').data)[0].unread).toBe(false)
  })

  it('conversation inconnue → known faux (relire le serveur) ; message plus ancien ignoré', () => {
    const data = inbox([conversation('a')])
    expect(applyIncomingMessage(data, row('z', LINA, '2026-12-10T13:00:00Z'), ME).known).toBe(false)
    expect(applyIncomingMessage(data, row('a', LINA, '2026-12-01T13:00:00Z'), ME).data).toBe(data)
  })

  it('markReadInInbox et removeFromInbox', () => {
    const data = inbox([conversation('a', { unread: true }), conversation('b')])
    expect(flattenInbox(markReadInInbox(data, 'a'))[0].unread).toBe(false)
    expect(markReadInInbox(data, 'b')).toBe(data)
    expect(flattenInbox(removeFromInbox(data, 'a')).map((c) => c.id)).toEqual(['b'])
  })
})

describe('affichage', () => {
  it('previewText : « Toi : », prénom dans un groupe, « Photo »', () => {
    expect(previewText(conversation('a', { last_message: { id: 'x', sender_id: ME, body: 'Ok  !', has_media: false, created_at: '' } }), ME)).toBe('Toi : Ok !')
    const group = conversation('g', {
      is_group: true,
      others: [
        { user_id: LINA, role: 'member', profile: { id: LINA, username: 'lina', display_name: 'Lina Haddad', avatar_url: null } },
        { user_id: SAM, role: 'member', profile: null },
      ],
      last_message: { id: 'x', sender_id: LINA, body: '', has_media: true, created_at: '' },
    })
    expect(previewText(group, ME)).toBe('Lina : Photo')
    expect(previewText({ ...group, last_message: { id: 'y', sender_id: SAM, body: 'Yo', has_media: false, created_at: '' } }, ME)).toBe('Quelqu’un : Yo')
    expect(previewText(conversation('v', { last_message: null }), ME)).toBe('Pas encore de message')
  })

  it('filterConversations ignore accents et majuscules, cherche aussi les pseudos', () => {
    const list = [conversation('a', { title: 'Élodie Martin' }), conversation('b')]
    expect(filterConversations(list, 'elodie').map((c) => c.id)).toEqual(['a'])
    expect(filterConversations(list, 'LINA').map((c) => c.id)).toEqual(['a', 'b'])
    expect(filterConversations(list, '  ')).toBe(list)
  })
})
