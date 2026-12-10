/*
 * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/lib/media/upload.ts.
 * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.
 * Limites des buckets Storage et tailles maximales des images.
 */
export type MediaBucket = 'avatars' | 'post-media' | 'message-media'

export type MediaKind = 'image' | 'video'

export const MIB = 1024 * 1024

/** Limites des buckets (identiques à supabase/migrations/…_storage_realtime.sql). */
export const MEDIA_LIMITS = {
  avatars: {
    maxBytes: 2 * MIB,
    types: ['image/jpeg', 'image/png', 'image/webp'],
  },
  'post-media': {
    maxBytes: 50 * MIB,
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime'],
  },
  'message-media': {
    maxBytes: 10 * MIB,
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
} as const satisfies Record<MediaBucket, { maxBytes: number; types: readonly string[] }>

/** Plus grand côté (px) d'une image après préparation. */
export const MAX_IMAGE_DIMENSION = 2048

/** Plus grand côté (px) d'un avatar (affiché au plus en 96 px). */
export const MAX_AVATAR_DIMENSION = 1024
