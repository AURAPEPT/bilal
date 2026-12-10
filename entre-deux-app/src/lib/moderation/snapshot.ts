import { z } from 'zod'
import type { Json } from '@/lib/database.types'
import type { ReportTarget } from './labels'

/*
 * Lecture des copies figées de contenus (reports.content_snapshot, moderation_actions.content_snapshot),
 * produites par la fonction SQL private.content_snapshot. Isomorphe, tolérante : un champ
 * inattendu donne une vue partielle, jamais une erreur. Ces copies sont du TEXTE : on les affiche
 * telles quelles (React échappe tout), jamais en HTML.
 */

export type MediaBucket = 'post-media' | 'message-media' | 'avatars'
export type MediaRef = { bucket: MediaBucket; path: string; kind: 'image' | 'video' }

/** Vue normalisée d'un contenu signalé (copie ou lecture directe pour une notice). */
export type SnapshotView = {
  type: ReportTarget
  id: string | null
  /** Pseudo de l'auteur (posts, commentaires, messages, offres) ou du profil. */
  username: string | null
  /** Date de publication / création. */
  createdAt: string | null
  /** Titre court (offre, groupe, nom affiché d'un profil). */
  title: string | null
  /** Texte principal (corps, description, bio). */
  body: string | null
  /** Informations complémentaires « libellé : valeur » (catégorie, ville, contrat…). */
  facts: { label: string; value: string }[]
  /** Fichiers rattachés (buckets privés ou avatar public). */
  media: MediaRef[]
  /** Post d'un message : conversation de groupe ? (jamais l'identifiant de la conversation à l'écran). */
  isGroupMessage: boolean | null
  /** Identifiant du post parent (commentaire). */
  postId: string | null
  /** Slug du groupe (lien). */
  slug: string | null
}

const STORAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$/i
const AVATAR_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/

const text = z.string().nullish().catch(null)
const mediaItem = z.object({ path: z.string(), kind: z.enum(['image', 'video']).catch('image') })
const raw = z
  .object({
    type: z.enum(['post', 'comment', 'message', 'profile', 'offer', 'community']),
    id: text,
    author_username: text,
    sender_username: text,
    username: text,
    display_name: text,
    body: text,
    bio: text,
    job_search: text,
    city: text,
    status: text,
    category: text,
    visibility: text,
    community_id: text,
    created_at: text,
    edited_at: text,
    post_id: text,
    is_group: z.boolean().nullish().catch(null),
    media: z.array(z.unknown()).nullish().catch(null),
    media_path: text,
    media_kind: text,
    avatar_path: text,
    contract: text,
    title: text,
    company: text,
    salary: text,
    url: text,
    description: text,
    contact: text,
    expires_at: text,
    slug: text,
    name: text,
  })

const CATEGORY_TEXT: Record<string, string> = { tip: 'Astuce', discut: 'Discut’', sortie: 'Sortie', moral: 'Moral' }
const VISIBILITY_TEXT: Record<string, string> = { public: 'Tous les membres', friends: 'Amis seulement', private: 'Privé' }
const CONTRACT_TEXT: Record<string, string> = {
  interim: 'Intérim',
  cdd: 'CDD',
  cdi: 'CDI',
  alternance: 'Alternance',
  saisonnier: 'Saisonnier',
}

function fact(label: string, value: string | null | undefined): { label: string; value: string } | null {
  return value && value.trim() ? { label, value: value.trim() } : null
}

/** Analyse une copie de contenu ; null si elle est vide ou illisible. */
export function parseSnapshot(value: Json | null | undefined): SnapshotView | null {
  const parsed = raw.safeParse(value)
  if (!parsed.success) return null
  const s = parsed.data
  const type: ReportTarget = s.type
  const media: MediaRef[] = []
  const facts = (items: ({ label: string; value: string } | null)[]) =>
    items.filter((item): item is { label: string; value: string } => item !== null)

  const base: SnapshotView = {
    type,
    id: s.id ?? null,
    username: null,
    createdAt: s.created_at ?? null,
    title: null,
    body: null,
    facts: [],
    media,
    isGroupMessage: null,
    postId: null,
    slug: null,
  }

  switch (type) {
    case 'post': {
      for (const item of s.media ?? []) {
        const m = mediaItem.safeParse(item)
        if (m.success && STORAGE_PATH.test(m.data.path)) media.push({ bucket: 'post-media', path: m.data.path, kind: m.data.kind })
      }
      return {
        ...base,
        username: s.author_username ?? null,
        body: s.body ?? null,
        facts: facts([
          fact('Catégorie', s.category ? (CATEGORY_TEXT[s.category] ?? s.category) : null),
          fact('Visibilité', s.visibility ? (VISIBILITY_TEXT[s.visibility] ?? s.visibility) : null),
          fact('Publié dans un groupe', s.community_id ? 'oui' : null),
          fact('Modifié', s.edited_at ? 'oui' : null),
        ]),
      }
    }
    case 'comment':
      return { ...base, username: s.author_username ?? null, body: s.body ?? null, postId: s.post_id ?? null }
    case 'message': {
      if (s.media_path && STORAGE_PATH.test(s.media_path)) {
        media.push({ bucket: 'message-media', path: s.media_path, kind: s.media_kind === 'video' ? 'video' : 'image' })
      }
      return {
        ...base,
        username: s.sender_username ?? null,
        body: s.body ?? null,
        isGroupMessage: s.is_group ?? null,
        facts: facts([fact('Conversation', s.is_group === true ? 'groupe de discussion' : s.is_group === false ? 'à deux' : null)]),
      }
    }
    case 'profile': {
      if (s.avatar_path && AVATAR_PATH.test(s.avatar_path)) media.push({ bucket: 'avatars', path: s.avatar_path, kind: 'image' })
      return {
        ...base,
        username: s.username ?? null,
        title: s.display_name ?? null,
        body: s.bio ?? null,
        facts: facts([fact('Recherche', s.job_search), fact('Ville', s.city)]),
      }
    }
    case 'offer':
      return {
        ...base,
        username: s.author_username ?? null,
        title: s.title ?? null,
        body: s.description ?? null,
        facts: facts([
          fact('Contrat', s.contract ? (CONTRACT_TEXT[s.contract] ?? s.contract) : null),
          fact('Employeur', s.company),
          fact('Ville', s.city),
          fact('Salaire', s.salary),
          fact('Lien', s.url),
          fact('Pour postuler', s.contact),
        ]),
      }
    case 'community': {
      if (s.avatar_path && AVATAR_PATH.test(s.avatar_path)) media.push({ bucket: 'avatars', path: s.avatar_path, kind: 'image' })
      return {
        ...base,
        title: s.name ?? null,
        body: s.description ?? null,
        slug: s.slug ?? null,
        facts: facts([fact('Visibilité', s.visibility ? (VISIBILITY_TEXT[s.visibility] ?? s.visibility) : null)]),
      }
    }
  }
}

/** Extrait d'une ligne (≤ max caractères) pour l'exposé des motifs ; null si aucun texte. */
export function snapshotExcerpt(view: SnapshotView | null, max = 200): string | null {
  if (!view) return null
  const source = [view.title, view.body].filter((part): part is string => Boolean(part && part.trim())).join(' — ')
  const flat = source.replace(/\s+/g, ' ').trim()
  if (!flat) return null
  return flat.length > max ? `${flat.slice(0, Math.max(1, max - 1)).trimEnd()}…` : flat
}

/** Lien interne vers le contenu s'il est encore en ligne (jamais pour un message privé). */
export function snapshotHref(view: SnapshotView): string | null {
  switch (view.type) {
    case 'post':
      return view.id ? `/post/${view.id}` : null
    case 'comment':
      return view.postId ? `/post/${view.postId}` : null
    case 'offer':
      return view.id ? `/taff/${view.id}` : null
    case 'profile':
      return view.username ? `/u/${view.username}` : null
    case 'community':
      return view.slug ? `/groupes/${view.slug}` : null
    case 'message':
      return null
  }
}
