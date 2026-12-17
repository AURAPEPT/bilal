'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import { LIMITS } from '@/config/policy'
import { fail, ok, type ActionResult } from '@/lib/actions/result'
import { getSessionUser } from '@/lib/auth'
import { APP_ERROR_MESSAGES, humanizeError, SESSION_EXPIRED_MESSAGE } from '@/lib/errors'
import { removeIfOrphaned } from '@/lib/media/cleanup'
import { isOwnMediaPath, verifyUploadedMedia } from '@/lib/media/verify'
import {
  countUnreadConversations,
  getMessages,
  isValidCursor,
  listConversations,
  MESSAGE_SELECT,
  toMessageViews,
  type MessageRow,
} from '@/lib/messages/queries'
import {
  CANNOT_SEND_MESSAGE,
  CONVERSATIONS_SCAN_MAX,
  GROUP_CHAT_MAX_OTHERS,
  GROUP_CHAT_MIN_OTHERS,
  MESSAGES_PAGE_MAX,
  type ConversationSummary,
  type MessageCursor,
  type MessagePage,
  type MessageView,
} from '@/lib/messages/types'
import { createClient } from '@/lib/supabase/server'

/*
 * Server Actions de la messagerie (propriétaire : agent MESSAGES).
 * - Chaque action revérifie l'utilisateur (le proxy ne protège pas les POST).
 * - Client serveur de l'utilisateur uniquement : RLS + RPC security definer.
 * - Aucun identifiant d'expéditeur venant du client : sender_id = utilisateur de la session.
 * - Erreurs renvoyées en français via humanizeError (jamais de détail technique).
 */

const uuid = z.string().uuid()
const uuidList = z.array(uuid).max(GROUP_CHAT_MAX_OTHERS)

/** Message photo : chemin `{uid}/{uuid}.{ext}` dans le bucket message-media. */
const MESSAGE_MEDIA_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/

/** Texte sans caractères de contrôle (sauf retours à la ligne et tabulations). */
function stripControlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
}

const cursorSchema = z.object({ at: z.string().min(1).max(40), id: uuid })

/* ---------------------------------------------------------------------------
   Conversations
--------------------------------------------------------------------------- */

/**
 * Ouvre (ou crée) la conversation 1:1 avec un·e ami·e (RPC get_or_create_dm).
 * Utilisée par la page profil (agent COMPTES) puis `router.push('/messages/' + id)`.
 */
export async function startDirectMessage(otherUserId: string): Promise<ActionResult<{ conversationId: string }>> {
  const parsed = uuid.safeParse(otherUserId)
  if (!parsed.success) return fail('Cette personne est introuvable.')

  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  if (parsed.data === user.id) return fail(humanizeError('invalid_target'))

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_or_create_dm', { other_user: parsed.data })
  if (error || !data) return fail(humanizeError(error))
  return ok({ conversationId: data })
}

const createGroupSchema = z.object({
  title: z
    .string()
    .max(LIMITS.groupChatTitle, `Le nom du groupe fait ${LIMITS.groupChatTitle} caractères maximum.`)
    .transform((value) => stripControlChars(value).trim())
    .optional(),
  memberIds: z
    .array(uuid)
    .transform((ids) => [...new Set(ids)])
    .refine(
      (ids) => ids.length >= GROUP_CHAT_MIN_OTHERS && ids.length <= GROUP_CHAT_MAX_OTHERS,
      APP_ERROR_MESSAGES.invalid_members,
    ),
})

export type CreateGroupChatInput = z.input<typeof createGroupSchema>

/** Crée un groupe de discussion avec 2 à 49 ami·es (RPC create_group_chat, 20 par jour). */
export async function createGroupChat(input: CreateGroupChatInput): Promise<ActionResult<{ conversationId: string }>> {
  const parsed = createGroupSchema.safeParse(input)
  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors
    return fail(flat.memberIds?.[0] ?? flat.title?.[0] ?? APP_ERROR_MESSAGES.invalid_members, flat)
  }
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const memberIds = parsed.data.memberIds.filter((id) => id !== user.id)
  if (memberIds.length < GROUP_CHAT_MIN_OTHERS) return fail(APP_ERROR_MESSAGES.invalid_members)

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('create_group_chat', {
    title: parsed.data.title ?? '',
    member_ids: memberIds,
  })
  if (error || !data) return fail(humanizeError(error))
  return ok({ conversationId: data })
}

/** Ajoute des ami·es à un groupe dont on est membre (RPC add_group_chat_members, 50 membres max). */
export async function addGroupMembers(
  conversationId: string,
  memberIds: string[],
): Promise<ActionResult<{ added: number }>> {
  const id = uuid.safeParse(conversationId)
  const ids = uuidList.safeParse(memberIds)
  if (!id.success) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  if (!ids.success || ids.data.length === 0) return fail('Choisis au moins une personne à ajouter.')

  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const unique = [...new Set(ids.data)].filter((memberId) => memberId !== user.id)
  if (unique.length === 0) return fail('Choisis au moins une personne à ajouter.')

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_group_chat_members', { conversation: id.data, member_ids: unique })
  if (error) return fail(humanizeError(error))
  refresh()
  return ok({ added: unique.length })
}

/** Quitte une conversation (1:1 ou groupe). La base promeut un nouvel admin si besoin. */
export async function leaveConversation(conversationId: string): Promise<ActionResult> {
  const id = uuid.safeParse(conversationId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { error } = await supabase.rpc('leave_conversation', { conversation: id.data })
  if (error) return fail(humanizeError(error))
  return ok()
}

/**
 * Marque la conversation comme lue (last_read_at = maintenant) et renvoie le nouveau
 * nombre de conversations non lues (pastille de la coquille).
 */
export async function markConversationRead(conversationId: string): Promise<ActionResult<{ unread: number | null }>> {
  const id = uuid.safeParse(conversationId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { error } = await supabase.rpc('mark_conversation_read', { conversation: id.data })
  if (error) return fail(humanizeError(error))
  const unread = await countUnreadConversations(user.id, supabase).catch(() => null)
  return ok({ unread })
}

/** Nombre de conversations non lues (pastille « Messages » en temps réel). */
export async function getUnreadConversationsCount(): Promise<ActionResult<{ unread: number }>> {
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    return ok({ unread: await countUnreadConversations(user.id) })
  } catch (error) {
    return fail(humanizeError(error))
  }
}

/**
 * Bloque l'autre personne d'une conversation 1:1. Son identifiant est déduit côté
 * serveur de la conversation (jamais fourni par le client).
 */
export async function blockConversationPartner(conversationId: string): Promise<ActionResult> {
  const id = uuid.safeParse(conversationId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.invalid_conversation)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data: conversation, error } = await supabase
    .from('conversations')
    .select('id, is_group, dm_key')
    .eq('id', id.data)
    .maybeSingle()
  if (error) return fail(humanizeError(error))
  if (!conversation || conversation.is_group || !conversation.dm_key) return fail(APP_ERROR_MESSAGES.invalid_conversation)

  const [a, b] = conversation.dm_key.split(':')
  const otherId = a === user.id ? b : a
  if (!uuid.safeParse(otherId).success || otherId === user.id) return fail(APP_ERROR_MESSAGES.invalid_target)

  const { error: blockError } = await supabase.rpc('block_user', { target: otherId })
  if (blockError) return fail(humanizeError(blockError))
  refresh()
  return ok()
}

/** Page suivante de la liste des conversations (« Afficher plus »). */
export async function loadConversations(
  limit: number,
): Promise<ActionResult<{ conversations: ConversationSummary[]; hasMore: boolean }>> {
  const parsed = z.number().int().min(1).max(CONVERSATIONS_SCAN_MAX).safeParse(limit)
  if (!parsed.success) return fail('Impossible de charger plus de conversations.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    return ok(await listConversations({ limit: parsed.data }))
  } catch (error) {
    return fail(humanizeError(error))
  }
}

/* ---------------------------------------------------------------------------
   Messages
--------------------------------------------------------------------------- */

const sendMessageSchema = z
  .object({
    conversationId: uuid,
    body: z
      .string()
      .transform((value) => stripControlChars(value).trim())
      .refine((value) => value.length <= LIMITS.messageBody, `Ton message fait ${LIMITS.messageBody} caractères maximum.`),
    mediaPath: z.string().max(120).regex(MESSAGE_MEDIA_PATH).nullish(),
  })
  .refine((value) => value.body.length > 0 || Boolean(value.mediaPath), 'Écris un message ou ajoute une photo.')

export type SendMessageInput = z.input<typeof sendMessageSchema>

/**
 * Envoie un message (texte ≤ 2000 caractères et/ou une photo déjà envoyée dans
 * message-media). L'expéditeur est TOUJOURS l'utilisateur de la session ; la photo doit
 * être dans son dossier et son contenu réel est vérifié (sinon elle est supprimée).
 */
export async function sendMessage(input: SendMessageInput): Promise<ActionResult<MessageView>> {
  const parsed = sendMessageSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Message invalide.')

  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const { conversationId, body } = parsed.data
  const mediaPath = parsed.data.mediaPath ?? null
  const supabase = await createClient()

  if (mediaPath) {
    if (!mediaPath.startsWith(`${user.id}/`) || !isOwnMediaPath(mediaPath, user.id)) {
      return fail('Cette photo est invalide. Choisis-la à nouveau.')
    }
    // Contenu réel du fichier (le type MIME déclaré par le navigateur ne suffit pas).
    const check = await verifyUploadedMedia('message-media', mediaPath, user.id, 'image')
    if (!check.ok) return fail(check.error)
  }

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body,
      media_path: mediaPath,
      media_kind: mediaPath ? 'image' : null,
    })
    .select(MESSAGE_SELECT)
    .single()

  if (error || !data) {
    // Le fichier ne sera référencé par aucun message : on le retire (dossier de l'utilisateur).
    if (mediaPath) await supabase.storage.from('message-media').remove([mediaPath]).catch(() => undefined)
    if (error?.code === '42501') {
      const [{ data: active }, { data: canSend }] = await Promise.all([
        supabase.rpc('is_active_user'),
        supabase.rpc('can_send_message', { conversation_id: conversationId }),
      ])
      if (active === false) return fail(APP_ERROR_MESSAGES.account_suspended)
      if (canSend === false) return fail(CANNOT_SEND_MESSAGE)
    }
    return fail(humanizeError(error))
  }

  const [message] = await toMessageViews([data as unknown as MessageRow])
  return ok(message)
}

/** Supprime un de ses messages (et sa photo, sauf si elle sert de preuve à la modération). */
export async function deleteMessage(messageId: string): Promise<ActionResult> {
  const id = uuid.safeParse(messageId)
  if (!id.success) return fail(APP_ERROR_MESSAGES.not_found)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('messages')
    .delete()
    .eq('id', id.data)
    .eq('sender_id', user.id)
    .select('id, media_path')
  if (error) return fail(humanizeError(error))
  const deleted = data?.[0]
  if (!deleted) return fail(APP_ERROR_MESSAGES.not_found)

  // Photo supprimée seulement si elle ne sert pas de preuve à un signalement (cf. cleanup.ts).
  if (deleted.media_path) await removeIfOrphaned('message-media', user.id, [deleted.media_path])
  return ok()
}

/** Messages plus anciens que `before` (historique, vers le haut). */
export async function loadOlderMessages(
  conversationId: string,
  before: MessageCursor,
  limit?: number,
): Promise<ActionResult<MessagePage>> {
  const id = uuid.safeParse(conversationId)
  const cursor = cursorSchema.safeParse(before)
  if (!id.success || !cursor.success || !isValidCursor(cursor.data)) return fail('Impossible de charger ces messages.')
  const size = z.number().int().min(1).max(MESSAGES_PAGE_MAX).safeParse(limit ?? 30)
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    return ok(await getMessages(id.data, { before: cursor.data, limit: size.success ? size.data : undefined }))
  } catch (error) {
    return fail(humanizeError(error))
  }
}

/**
 * Messages plus récents que `after` (resynchronisation après une coupure du temps réel),
 * ou les plus récents si `after` est null.
 */
export async function loadNewerMessages(
  conversationId: string,
  after: MessageCursor | null,
): Promise<ActionResult<MessagePage>> {
  const id = uuid.safeParse(conversationId)
  if (!id.success) return fail('Impossible de charger ces messages.')
  const cursor = after === null ? null : cursorSchema.safeParse(after)
  if (cursor && (!cursor.success || !isValidCursor(cursor.data))) return fail('Impossible de charger ces messages.')
  const user = await getSessionUser()
  if (!user) return fail(SESSION_EXPIRED_MESSAGE)
  try {
    const page = await getMessages(id.data, {
      after: cursor?.success ? cursor.data : undefined,
      limit: MESSAGES_PAGE_MAX,
    })
    return ok(page)
  } catch (error) {
    return fail(humanizeError(error))
  }
}
