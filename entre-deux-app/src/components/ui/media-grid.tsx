'use client'

import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Lightbox } from './lightbox'

export type MediaItem = {
  /** URL déjà signée (générée côté serveur). */
  url: string
  kind: 'image' | 'video'
  width?: number | null
  height?: number | null
  /** Description de l'image si connue. */
  alt?: string
}

export type MediaGridProps = {
  items: MediaItem[]
  /** Contexte lu avec chaque média, ex. « Photo de Lina ». */
  label?: string
  className?: string
}

/** Ratio largeur/hauteur borné entre 4:5 (portrait) et 1,91:1 (paysage). */
function ratioOf(item: MediaItem, fallback: number) {
  if (!item.width || !item.height) return fallback
  return Math.min(Math.max(item.width / item.height, 0.8), 1.91)
}

function Unavailable() {
  return (
    <span className="flex size-full min-h-32 flex-col items-center justify-center gap-2 bg-surface-2 text-sm text-muted">
      <ImageOff className="size-6" />
      Média indisponible
    </span>
  )
}

/**
 * Médias d'un post : 1 à 4 images (grille) ou 1 vidéo. Les images s'ouvrent
 * dans la visionneuse. Vidéo : contrôles natifs, pas de lecture automatique.
 *
 * @example <MediaGrid items={post.media} label={`Photo de ${author.display_name}`} />
 */
export function MediaGrid({ items, label = 'Photo', className }: MediaGridProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const markFailed = (url: string) => setFailed((prev) => new Set(prev).add(url))

  const video = items.find((item) => item.kind === 'video')
  if (video) {
    return (
      <div className={cn('overflow-hidden rounded-2xl border border-line bg-black', className)}>
        {failed.has(video.url) ? (
          <Unavailable />
        ) : (
          <video
            src={video.url}
            controls
            preload="metadata"
            playsInline
            aria-label={label.replace(/^Photo/, 'Vidéo')}
            onError={() => markFailed(video.url)}
            style={{ aspectRatio: ratioOf(video, 16 / 9) }}
            className="block max-h-[34rem] w-full object-contain"
          />
        )}
      </div>
    )
  }

  const images = items.filter((item) => item.kind === 'image').slice(0, 4)
  if (images.length === 0) return null
  const n = images.length

  return (
    <>
      <div
        className={cn(
          'grid gap-0.5 overflow-hidden rounded-2xl border border-line bg-line',
          n > 1 && 'aspect-[4/3] grid-cols-2',
          n > 2 && 'grid-rows-2',
          className,
        )}
      >
        {images.map((image, i) =>
          failed.has(image.url) ? (
            // Image en erreur : plus rien à agrandir, donc pas de bouton.
            <div key={`${image.url}-${i}`} className={cn('relative min-h-0 overflow-hidden', n === 3 && i === 0 && 'row-span-2')}>
              <Unavailable />
            </div>
          ) : (
            <button
              key={`${image.url}-${i}`}
              type="button"
              onClick={() => setLightboxIndex(i)}
              aria-haspopup="dialog"
              aria-label={`Agrandir : ${image.alt ?? label}${n > 1 ? ` (${i + 1} sur ${n})` : ''}`}
              className={cn(
                'group relative block min-h-0 cursor-zoom-in overflow-hidden bg-surface-2 focus-visible:outline-offset-[-3px]',
                n === 3 && i === 0 && 'row-span-2',
              )}
            >
              {/* URL signée Supabase : <img> natif, pas d'optimiseur. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => markFailed(image.url)}
                style={n === 1 ? { aspectRatio: ratioOf(image, 4 / 3) } : undefined}
                className={cn(
                  'block w-full object-cover transition-transform duration-300 ease-out-soft group-hover:scale-[1.02]',
                  n === 1 ? 'max-h-[34rem]' : 'h-full',
                )}
              />
            </button>
          ),
        )}
      </div>
      <Lightbox
        images={images.map((image) => ({
          url: image.url,
          alt: image.alt ?? label,
        }))}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
      />
    </>
  )
}
