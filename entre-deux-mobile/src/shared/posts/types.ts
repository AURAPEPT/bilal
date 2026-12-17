/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/posts/types.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 */
/**
 * Types d'affichage des posts (propriétaire : agent FIL ; importés par COMPTES, MESSAGES…).
 * Isomorphe : utilisable dans les Server et Client Components.
 */
import type { Enums } from '../database.types'

export type PostCategory = Enums<'post_category'>
export type PostVisibility = Enums<'post_visibility'>

/** Auteur d'un post ou d'un commentaire. `null` = compte supprimé (ou invisible car bloqué). */
export type PostAuthor = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
} | null

/** Média d'un post, avec une URL déjà signée (1 h). */
export type PostMediaView = {
  id: string
  kind: 'image' | 'video'
  url: string
  width: number | null
  height: number | null
}

/** Communauté d'un post (affichée si `showCommunity`). */
export type PostCommunity = { id: string; slug: string; name: string } | null

export type PostView = {
  id: string
  body: string
  category: Enums<'post_category'>
  visibility: Enums<'post_visibility'>
  community_id: string | null
  created_at: string
  edited_at: string | null
  author: PostAuthor
  media: PostMediaView[]
  like_count: number
  comment_count: number
  liked_by_me: boolean
  /** Sorties (catégorie « sortie ») : nombre de personnes qui ont dit « Je viens » (migration 9). */
  participant_count: number
  /** La personne connectée a dit « Je viens » à cette sortie. */
  is_participating: boolean
  is_mine: boolean
  /** Communauté (nom et slug) si le post est publié dans un groupe, sinon null. */
  community?: PostCommunity
}

/** Curseur de pagination (created_at, id) du dernier post affiché. */
export type PostCursor = { before: string; beforeId: string }

/** Source d'une liste de posts (rejouée par loadMorePosts). */
export type PostSource = {
  authorId?: string
  communityId?: string
  onlyFriends?: boolean
  category?: Enums<'post_category'>
}

export type PostPage = { posts: PostView[]; nextCursor: PostCursor | null }

/** Commentaire affiché sous un post. */
export type CommentView = {
  id: string
  post_id: string
  body: string
  created_at: string
  author: PostAuthor
  is_mine: boolean
  /** L'utilisateur courant peut le supprimer (auteur du commentaire ou du post). */
  can_delete: boolean
}

export type CommentCursor = { after: string; afterId: string }

export type CommentPage = { comments: CommentView[]; nextCursor: CommentCursor | null }

/** Personne qui a dit « Je viens » à une sortie (liste de la page du post). */
export type PostParticipant = {
  id: string
  username: string
  display_name: string
  avatar_url: string | null
  /** Date de la participation. */
  joined_at: string
}

/** Nombre maximal de participants listés sur la page d'une sortie (le compteur, lui, est exact). */
export const PARTICIPANTS_LIST_MAX = 50

/** On peut dire « Je viens » : sortie dont on n'est pas l'auteur (même règle que la base). */
export function canJoinOuting(post: Pick<PostView, 'category' | 'is_mine'>): boolean {
  return post.category === 'sortie' && !post.is_mine
}

/** « Personne pour l’instant », « 1 participant », « 4 participants ». */
export function participantCountLabel(count: number): string {
  const n = Math.max(0, Math.trunc(count))
  if (n === 0) return 'Personne pour l’instant'
  return `${n} ${n > 1 ? 'participants' : 'participant'}`
}

/**
 * Nom accessible du bouton « Je viens » : « Je viens à cette sortie, 4 participants » ou,
 * une fois inscrit, « J’y vais, 4 participants » (le bouton est alors enfoncé).
 */
export function participationButtonLabel(participating: boolean, count: number): string {
  const n = Math.max(0, Math.trunc(count))
  const people = `${n} ${n > 1 ? 'participants' : 'participant'}`
  return participating ? `J’y vais, ${people}` : `Je viens à cette sortie, ${people}`
}

/** Taille de page par défaut et maximale. */
export const POSTS_PAGE_SIZE = 20
export const POSTS_PAGE_MAX = 50
export const COMMENTS_PAGE_SIZE = 30
export const COMMENTS_PAGE_MAX = 50
