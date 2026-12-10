import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge doit connaître nos tokens personnalisés (globals.css) pour
 * résoudre correctement les conflits : sans ça, `text-display` (taille) et
 * `text-ink` (couleur) seraient vus comme le même groupe et l'un écraserait l'autre.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['display', 'title'],
      radius: ['card', 'field', 'sticker'],
      shadow: ['card', 'pop', 'sticker', 'sticker-sm', 'glow'],
    },
  },
})

/**
 * Concatène des classes conditionnelles (clsx) puis résout les conflits
 * Tailwind (tailwind-merge) : la dernière classe gagne.
 *
 * @example cn('px-4 text-muted', isActive && 'text-ink', className)
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
