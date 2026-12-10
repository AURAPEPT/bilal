/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/messages/types.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/*
 * Types et constantes de la messagerie (propriétaire : agent MESSAGES).
 * Isomorphe : importable côté serveur comme client (aucun accès réseau ici).
 */
import type { Enums } from '../database.types'

/** Personne affichée dans la messagerie. */
export type ChatPerson = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
}

/** Membre d'une conversation. `profile` null : compte supprimé ou masqué (blocage). */
export type ConversationMemberView = {
  user_id: string
  role: Enums<'conversation_role'>
  profile: ChatPerson | null
}

/** Aperçu du dernier message visible d'une conversation (liste). */
export type MessagePreview = {
  id: string
  sender_id: string
  body: string
  has_media: boolean
  created_at: string
}

/** Ligne de la liste des conversations. */
export type ConversationSummary = {
  id: string
  is_group: boolean
  /** Titre affiché : nom de l'ami·e (1:1), titre du groupe ou noms des membres. */
  title: string
  last_message_at: string | null
  created_at: string
  /** Dernier message plus récent que ma dernière lecture. */
  unread: boolean
  /** Autres membres (sans moi), dans l'ordre d'arrivée ; au plus MEMBERS_PREVIEW_MAX. */
  others: ConversationMemberView[]
  /** Nombre total de membres, moi compris. */
  member_count: number
  last_message: MessagePreview | null
}

/** Média d'un message : `url` signée (1 h), null si indisponible (fichier supprimé, accès refusé). */
export type MessageMediaView = { kind: 'image'; url: string | null }

/** Message affichable. `sender` null : compte supprimé ou masqué. */
export type MessageView = {
  id: string
  conversation_id: string
  sender_id: string
  sender: ChatPerson | null
  body: string
  media: MessageMediaView | null
  created_at: string
}

/** Curseur de pagination (created_at, id) d'un message. */
export type MessageCursor = { at: string; id: string }

export type MessagePage = {
  /** Du plus ancien au plus récent. */
  messages: MessageView[]
  /** Il reste des messages dans ce sens (plus anciens pour une page « avant », plus récents pour « après »). */
  hasMore: boolean
}

/** Conversation ouverte (/messages/[id]). */
export type ConversationDetail = {
  id: string
  is_group: boolean
  title: string
  /** Titre choisi pour un groupe (null : titre calculé à partir des membres). */
  custom_title: string | null
  created_at: string
  my_role: Enums<'conversation_role'>
  my_last_read_at: string | null
  /** Le dernier message était non lu à l'ouverture (pastille à décrémenter). */
  was_unread: boolean
  /** Tous les membres, moi compris (moi en premier). */
  members: ConversationMemberView[]
  /** 1:1 : l'autre personne (profil null si compte supprimé ou blocage). */
  other: { user_id: string; profile: ChatPerson | null } | null
  /** J'ai bloqué l'autre personne (1:1). */
  blocked_by_me: boolean
  /** Je peux écrire (membre ; en 1:1, toujours ami·es et aucun blocage). */
  can_send: boolean
}

/** Taille d'une page de messages. */
export const MESSAGES_PAGE_SIZE = 30
/** Taille maximale d'une page de messages (borne des Server Actions). */
export const MESSAGES_PAGE_MAX = 50
/** Conversations affichées par page dans la liste. */
export const CONVERSATIONS_PAGE_SIZE = 40
/** Plafond de conversations parcourues pour trier la liste. */
export const CONVERSATIONS_SCAN_MAX = 500
/** Membres d'un groupe gardés pour l'aperçu (avatars, titre calculé). */
export const MEMBERS_PREVIEW_MAX = 6
/** Membres d'un groupe de discussion (créateur compris), comme la base. */
export const GROUP_CHAT_MAX_MEMBERS = 50
/** Autres membres choisis à la création d'un groupe (2 à 49). */
export const GROUP_CHAT_MIN_OTHERS = 2
export const GROUP_CHAT_MAX_OTHERS = 49

/** Message renvoyé quand la base refuse un envoi (plus ami·es, blocage, plus membre). */
export const CANNOT_SEND_MESSAGE = 'Tu ne peux plus écrire dans cette conversation.'

/** Libellé d'une personne dont le profil n'est pas lisible. */
export const UNAVAILABLE_ACCOUNT = 'Compte indisponible'

export function personName(person: ChatPerson | null | undefined): string {
  return person?.display_name ?? UNAVAILABLE_ACCOUNT
}

/** Titre d'un groupe sans nom : « Lina, Yanis et 3 autres ». */
export function groupTitleFromMembers(others: ConversationMemberView[], memberCount: number): string {
  const names = others
    .map((m) => m.profile?.display_name)
    .filter((n): n is string => Boolean(n))
    .slice(0, 2)
  const rest = Math.max(0, memberCount - 1 - names.length)
  if (names.length === 0) return 'Groupe'
  if (rest === 0) return names.join(' et ')
  return `${names.join(', ')} et ${rest} autre${rest > 1 ? 's' : ''}`
}

/** Titre affiché d'une conversation. */
export function conversationTitle(opts: {
  isGroup: boolean
  customTitle: string | null
  others: ConversationMemberView[]
  memberCount: number
}): string {
  if (!opts.isGroup) return personName(opts.others[0]?.profile)
  const custom = opts.customTitle?.trim()
  if (custom) return custom
  return groupTitleFromMembers(opts.others, opts.memberCount)
}
