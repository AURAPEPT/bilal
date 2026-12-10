'use client'

import { useState } from 'react'
import { cn } from '@/lib/cn'
import { initialsOf } from './helpers'

const sizes = {
  xs: 'size-6 text-[0.625rem]',
  sm: 'size-8 text-xs',
  md: 'size-10 text-sm',
  lg: 'size-12 text-base',
  xl: 'size-16 text-xl',
  '2xl': 'size-24 text-3xl',
} as const

export type AvatarSize = keyof typeof sizes

/** Couleurs « sticker » des initiales, choisies de façon déterministe. */
const HUES = ['bg-sun', 'bg-mint', 'bg-sky', 'bg-lilac', 'bg-rose', 'bg-tangerine', 'bg-accent'] as const

function hash(value: string) {
  let h = 0
  for (const char of value) h = (h * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return h
}

export type AvatarProps = {
  /** URL de l'image (publique ou signée). Sans URL ou en cas d'erreur : initiales colorées. */
  src?: string | null
  /** Nom affiché : sert au texte alternatif et aux initiales. */
  name: string
  /** Graine de la couleur (mets le pseudo pour rester stable si le nom change). */
  seed?: string
  size?: AvatarSize
  /** Anneau vert « en ligne ». */
  online?: boolean
  /** À mettre quand le nom est écrit juste à côté (évite une double lecture). */
  decorative?: boolean
  className?: string
}

/**
 * Avatar en « squircle » (forme maison, pas un rond).
 * @example <Avatar src={avatarUrl} name={profile.display_name} seed={profile.username} size="lg" />
 */
export function Avatar({ src, name, seed, size = 'md', online = false, decorative = false, className }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src) && src !== failedSrc
  const hue = HUES[hash(seed ?? name) % HUES.length]

  return (
    <span
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : online ? `${name} (en ligne)` : name}
      aria-hidden={decorative || undefined}
      className={cn(
        'relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-[35%] font-display font-bold leading-none text-sticker-ink',
        sizes[size],
        !showImage && hue,
        online && 'outline-2 outline-offset-2 outline-success',
        className,
      )}
    >
      {showImage ? (
        // URL Supabase (publique ou signée) : <img> natif, pas d'optimiseur à configurer.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src ?? undefined}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailedSrc(src ?? null)}
          className="size-full bg-surface-2 object-cover"
        />
      ) : (
        // Initiales en contenu CSS : ce n'est pas un libellé (pas de « LB » dans le nom
        // visible d'un bouton, ni dans un copier-coller) ; le nom est porté par aria-label.
        <span aria-hidden="true" data-initials={initialsOf(name)} className="before:content-[attr(data-initials)]" />
      )}
    </span>
  )
}

export type AvatarStackProps = {
  people: { name: string; src?: string | null; seed?: string }[]
  /** Nombre d'avatars visibles avant « +N ». */
  max?: number
  size?: Extract<AvatarSize, 'xs' | 'sm' | 'md'>
  /** Texte lu (défaut : « Lina, Yanis et 3 autres »). */
  label?: string
  className?: string
}

/** Avatars qui se chevauchent (membres d'un groupe, participants…). */
export function AvatarStack({ people, max = 4, size = 'sm', label, className }: AvatarStackProps) {
  const visible = people.slice(0, max)
  const rest = people.length - visible.length
  const names = visible.slice(0, 2).map((p) => p.name)
  const others = people.length - names.length
  const defaultLabel = others > 0 ? `${names.join(', ')} et ${others} autre${others > 1 ? 's' : ''}` : names.join(' et ')

  return (
    <span role="img" aria-label={label ?? defaultLabel} className={cn('inline-flex items-center', className)}>
      {visible.map((person, i) => (
        <Avatar
          key={`${person.seed ?? person.name}-${i}`}
          src={person.src}
          name={person.name}
          seed={person.seed}
          size={size}
          decorative
          className={cn('ring-2 ring-surface', i > 0 && (size === 'md' ? '-ml-3' : '-ml-2'))}
        />
      ))}
      {rest > 0 ? (
        <span
          aria-hidden="true"
          className={cn(
            '-ml-2 inline-flex items-center justify-center rounded-[35%] bg-surface-3 font-bold tabular-nums text-ink ring-2 ring-surface',
            sizes[size],
          )}
        >
          +{rest}
        </span>
      ) : null}
    </span>
  )
}
