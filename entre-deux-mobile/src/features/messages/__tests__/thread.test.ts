// Propriétaire : MOBILE-SOCIAL
import { describe, expect, it } from '@jest/globals'
import type { PickedMedia } from '@/lib/media'
import type { ChatPerson, MessageView } from '@/shared/messages/types'
import {
  addPending,
  buildRows,
  confirmPending,
  discardPending,
  failPending,
  firstUnreadId,
  markDeleted,
  mergeServerMessages,
  receiveMessage,
  retryPending,
  sortItems,
  toItem,
  type ChatItem,
  type MessageItem,
  type PendingItem,
} from '../thread'
import type { RealtimeMessageRow } from '../realtime'

const ME = '11111111-1111-4111-8111-111111111111'
const LINA = '22222222-2222-4222-8222-222222222222'
const CONV = '33333333-3333-4333-8333-333333333333'
const lina: ChatPerson = { id: LINA, username: 'lina', display_name: 'Lina Haddad', avatar_url: null }
const members = new Map<string, ChatPerson | null>([
  [ME, { id: ME, username: 'moi', display_name: 'Moi', avatar_url: null }],
  [LINA, lina],
])

function message(id: string, at: string, sender = LINA, body = `msg ${id}`): MessageView {
  return { id, conversation_id: CONV, sender_id: sender, sender: members.get(sender) ?? null, body, media: null, created_at: at }
}

function row(id: string, at: string, sender = LINA, body = `msg ${id}`, media: string | null = null): RealtimeMessageRow {
  return { id, conversation_id: CONV, sender_id: sender, body, media_path: media, media_kind: media ? 'image' : null, created_at: at }
}

function pending(key: string, body: string, file: PickedMedia | null = null): PendingItem {
  return { type: 'pending', key, body, file, created_at: '2026-12-10T10:10:00.000Z', status: 'sending' }
}

const ids = (items: ChatItem[]) => items.map((i) => (i.type === 'message' ? i.message.id : `pending:${i.key}`))

describe('receiveMessage (temps réel)', () => {
  const base: ChatItem[] = [toItem(message('m1', '2026-12-10T10:00:00.000Z')), toItem(message('m3', '2026-12-10T10:05:00.000Z'))]

  it('ajoute un message reçu à sa place (date puis id)', () => {
    const result = receiveMessage(base, row('m2', '2026-12-10T10:02:00.000Z'), ME, members)
    expect(result.outcome).toBe('added')
    expect(result.needsSync).toBe(false)
    expect(ids(result.next)).toEqual(['m1', 'm2', 'm3'])
    const added = result.next[1] as MessageItem
    expect(added.message.sender).toEqual(lina)
  })

  it('ignore un doublon (même id déjà affiché)', () => {
    const result = receiveMessage(base, row('m1', '2026-12-10T10:00:00.000Z'), ME, members)
    expect(result.outcome).toBe('duplicate')
    expect(result.next).toBe(base)
  })

  it('rattache l’écho de son propre envoi à l’envoi en cours au lieu de le doubler', () => {
    const items = addPending(base, pending('p1', 'Salut !'))
    const result = receiveMessage(items, row('m9', '2026-12-10T10:10:01.000Z', ME, 'Salut !'), ME, members)
    expect(result.outcome).toBe('echo')
    expect(ids(result.next)).toEqual(['m1', 'm3', 'pending:p1'])
    expect((result.next[2] as PendingItem).echo).toEqual({ id: 'm9', created_at: '2026-12-10T10:10:01.000Z' })
    // Le même écho reçu deux fois est ensuite un doublon.
    expect(receiveMessage(result.next, row('m9', '2026-12-10T10:10:01.000Z', ME, 'Salut !'), ME, members).outcome).toBe('duplicate')
  })

  it('photo ou expéditeur inconnu : message « à compléter » (rattrapage)', () => {
    const withPhoto = receiveMessage(base, row('m4', '2026-12-10T10:06:00.000Z', LINA, '', `${LINA}/x.jpg`), ME, members)
    expect(withPhoto.needsSync).toBe(true)
    const item = withPhoto.next.find((i) => i.key === 'm4') as MessageItem
    expect(item.hydrating).toBe(true)
    expect(item.message.media).toEqual({ kind: 'image', url: null })

    const stranger = receiveMessage(base, row('m5', '2026-12-10T10:07:00.000Z', '44444444-4444-4444-8444-444444444444'), ME, members)
    expect(stranger.needsSync).toBe(true)
  })
})

describe('envois (optimiste)', () => {
  const start: ChatItem[] = [toItem(message('m1', '2026-12-10T10:00:00.000Z'))]

  it('confirmPending : l’envoi devient le message du serveur', () => {
    const items = addPending(start, pending('p1', 'Coucou'))
    const next = confirmPending(items, 'p1', message('m2', '2026-12-10T10:10:00.000Z', ME, 'Coucou'))
    expect(ids(next)).toEqual(['m1', 'm2'])
    expect(next[1].key).toBe('p1')
  })

  it('confirmPending après un écho déjà converti : pas de doublon', () => {
    const items: ChatItem[] = [...start, toItem(message('m2', '2026-12-10T10:10:00.000Z', ME, 'Coucou')), pending('p1', 'Coucou')]
    const next = confirmPending(items, 'p1', message('m2', '2026-12-10T10:10:00.000Z', ME, 'Coucou'))
    expect(ids(next)).toEqual(['m1', 'm2'])
  })

  it('failPending sans écho : « Échec », puis Réessayer ou Annuler', () => {
    const items = addPending(start, pending('p1', 'Coucou'))
    const failed = failPending(items, 'p1', 'Pas de connexion.', { conversationId: CONV, viewerId: ME, me: null })
    expect(failed.needsSync).toBe(false)
    expect(failed.next[1]).toMatchObject({ type: 'pending', status: 'failed', error: 'Pas de connexion.' })
    expect(retryPending(failed.next, 'p1')[1]).toMatchObject({ status: 'sending', error: undefined })
    expect(ids(discardPending(failed.next, 'p1'))).toEqual(['m1'])
  })

  it('failPending après un écho : le message existe, il devient confirmé « à compléter »', () => {
    const items: ChatItem[] = [...start, { ...pending('p1', 'Coucou'), echo: { id: 'm2', created_at: '2026-12-10T10:10:00Z' } }]
    const failed = failPending(items, 'p1', 'Délai dépassé.', { conversationId: CONV, viewerId: ME, me: null })
    expect(failed.needsSync).toBe(true)
    expect(failed.next[1]).toMatchObject({ type: 'message', hydrating: true, message: { id: 'm2', body: 'Coucou', sender_id: ME } })
  })

  it('mergeServerMessages complète un message « à compléter » et remplace l’écho', () => {
    const items: ChatItem[] = [
      { ...toItem(message('m1', '2026-12-10T10:00:00.000Z')), hydrating: true },
      { ...pending('p1', 'Coucou'), echo: { id: 'm2', created_at: '2026-12-10T10:10:00Z' } },
    ]
    const full = { ...message('m1', '2026-12-10T10:00:00.000Z'), media: { kind: 'image' as const, url: 'https://exemple/s.jpg' } }
    const { next, added } = mergeServerMessages(items, [full, message('m2', '2026-12-10T10:10:00.000Z', ME, 'Coucou')])
    expect(added).toEqual([])
    expect(next[0]).toMatchObject({ hydrating: false, message: { media: { url: 'https://exemple/s.jpg' } } })
    expect(next[1]).toMatchObject({ type: 'message', key: 'p1', message: { id: 'm2' } })
  })
})

describe('markDeleted', () => {
  it('remplace le contenu par « Message supprimé » (une seule fois)', () => {
    const items: ChatItem[] = [toItem({ ...message('m1', '2026-12-10T10:00:00.000Z'), media: { kind: 'image', url: 'u' } })]
    const next = markDeleted(items, 'm1')
    expect(next[0]).toMatchObject({ deleted: true, message: { body: '', media: null } })
    expect(markDeleted(next, 'm1')).toBe(next)
    expect(markDeleted(items, 'inconnu')).toBe(items)
  })
})

describe('buildRows', () => {
  const now = new Date('2026-12-10T18:00:00').getTime()

  it('séparateurs de jour, série de bulles (5 min, même expéditeur) et repère « Non lus »', () => {
    const items = sortItems([
      toItem(message('a', '2026-12-09T09:00:00', LINA)),
      toItem(message('b', '2026-12-10T09:00:00', LINA)),
      toItem(message('c', '2026-12-10T09:02:00', LINA)),
      toItem(message('d', '2026-12-10T09:03:00', ME)),
      toItem(message('e', '2026-12-10T09:30:00', LINA)),
    ])
    const rows = buildRows(items, { viewerId: ME, now, firstUnreadId: 'e' })
    expect(rows.map((r) => (r.kind === 'item' ? r.key : r.kind))).toEqual(['day', 'a', 'day', 'b', 'c', 'd', 'unread', 'e'])
    const days = rows.filter((r) => r.kind === 'day').map((r) => (r.kind === 'day' ? r.label : ''))
    expect(days[1]).toBe('Aujourd’hui')
    const position = (key: string) => rows.find((r) => r.kind === 'item' && r.key === key)
    expect(position('b')).toMatchObject({ position: { first: true, last: false } })
    expect(position('c')).toMatchObject({ position: { first: false, last: true } })
    expect(position('d')).toMatchObject({ position: { first: true, last: true } })
  })

  it('firstUnreadId : premier message d’autrui après ma dernière lecture', () => {
    const list = [message('a', '2026-12-10T09:00:00Z'), message('b', '2026-12-10T09:05:00Z', ME), message('c', '2026-12-10T09:10:00Z')]
    expect(firstUnreadId(list, ME, '2026-12-10T09:01:00Z', true)).toBe('c')
    expect(firstUnreadId(list, ME, null, true)).toBe('a')
    expect(firstUnreadId(list, ME, null, false)).toBeNull()
  })
})
