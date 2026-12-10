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

/** Taille de page par défaut et maximale. */
export const POSTS_PAGE_SIZE = 20
export const POSTS_PAGE_MAX = 50
export const COMMENTS_PAGE_SIZE = 30
export const COMMENTS_PAGE_MAX = 50
