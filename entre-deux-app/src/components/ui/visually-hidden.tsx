import type { ComponentPropsWithRef } from 'react'
import { cn } from '@/lib/cn'

/**
 * Texte lu par les lecteurs d'écran mais invisible à l'écran.
 * @example <button><HeartIcon /><VisuallyHidden>J'aime</VisuallyHidden></button>
 */
export function VisuallyHidden({ className, ...props }: ComponentPropsWithRef<'span'>) {
  return <span className={cn('sr-only', className)} {...props} />
}
