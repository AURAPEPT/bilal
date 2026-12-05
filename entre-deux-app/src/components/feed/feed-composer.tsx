'use client'

import { useRouter } from 'next/navigation'
import { PostComposer } from '@/components/post/post-composer'

/**
 * Composeur en haut du fil. Ouvert et focalisé si l'URL contient ?compose=1 (bouton
 * « Poster » de la coquille) ; après publication, le paramètre est retiré de l'URL.
 */
export function FeedComposer({ autoFocus, afterPostHref }: { autoFocus: boolean; afterPostHref: string }) {
  const router = useRouter()
  return (
    <PostComposer
      // Nouveau montage quand on revient avec ?compose=1 : focus à nouveau.
      key={autoFocus ? 'compose' : 'idle'}
      autoFocus={autoFocus}
      onPosted={() => {
        if (autoFocus) router.replace(afterPostHref, { scroll: false })
      }}
    />
  )
}
