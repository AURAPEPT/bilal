'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { MessagesSquare } from 'lucide-react'
import { Button, EmptyState } from '@/components/ui'
import { loadMorePosts } from '@/lib/actions/posts'
import { humanizeError } from '@/lib/errors'
import type { PostCursor, PostSource, PostView } from '@/lib/posts/types'
import { PostCard } from './post-card'

export type PostListProps = {
  /** Première page (lue côté serveur avec getPosts). */
  initial: PostView[]
  nextCursor: PostCursor | null
  viewerId: string
  /** Mêmes options que getPosts : rejouées par loadMorePosts pour la suite. */
  source: PostSource
  /** Affiche le groupe de chaque post. */
  showCommunity?: boolean
  /** État vide personnalisé (sinon message générique). */
  empty?: ReactNode
  /** Nom accessible de la liste. */
  label?: string
}

/**
 * Liste de posts paginée par curseur : bouton « Voir plus » + chargement automatique
 * quand on approche du bas (IntersectionObserver). Se resynchronise si le serveur renvoie
 * une nouvelle première page (après publication, router.refresh()…).
 */
export function PostList({ initial, nextCursor, viewerId, source, showCommunity = false, empty, label = 'Posts' }: PostListProps) {
  const [posts, setPosts] = useState(initial)
  const [cursor, setCursor] = useState(nextCursor)
  const [prevInitial, setPrevInitial] = useState(initial)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const sentinelRef = useRef<HTMLDivElement>(null)
  const loadingRef = useRef(false)

  // Nouvelle première page venue du serveur : on repart d'elle.
  if (initial !== prevInitial) {
    setPrevInitial(initial)
    setPosts(initial)
    setCursor(nextCursor)
    setError(null)
  }

  const sourceKey = JSON.stringify(source)

  const loadMore = useCallback(async () => {
    if (!cursor || loadingRef.current) return
    loadingRef.current = true
    setLoading(true)
    setError(null)
    try {
      const result = await loadMorePosts(JSON.parse(sourceKey) as PostSource, cursor)
      if (!result.ok) {
        setError(result.error)
        return
      }
      const { posts: more, nextCursor: next } = result.data
      setPosts((current) => {
        const seen = new Set(current.map((p) => p.id))
        return [...current, ...more.filter((p) => !seen.has(p.id))]
      })
      setCursor(next)
      setAnnounce(
        more.length === 0
          ? 'Tu as tout vu.'
          : `${more.length} ${more.length > 1 ? 'posts chargés' : 'post chargé'}${next ? '' : ' : tu as tout vu.'}`,
      )
    } catch (e) {
      setError(humanizeError(e))
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [cursor, sourceKey])

  // Chargement automatique près du bas de la liste (pas après une erreur : bouton « Réessayer »).
  useEffect(() => {
    const node = sentinelRef.current
    if (!node || !cursor || error || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore()
      },
      { rootMargin: '600px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [cursor, error, loadMore])

  const removePost = useCallback((postId: string) => {
    setPosts((current) => current.filter((p) => p.id !== postId))
  }, [])
  const removeAuthor = useCallback((authorId: string) => {
    setPosts((current) => current.filter((p) => p.author?.id !== authorId))
  }, [])

  if (posts.length === 0 && !cursor) {
    return (
      <>
        {empty ?? (
          <EmptyState
            icon={MessagesSquare}
            tone="sky"
            title="Rien à afficher pour l’instant"
            description="Les posts apparaîtront ici dès qu’il y en aura."
          />
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-4" aria-label={label} aria-busy={loading || undefined}>
        {posts.map((post) => (
          <li key={post.id}>
            <PostCard
              post={post}
              viewerId={viewerId}
              showCommunity={showCommunity}
              onRemoved={removePost}
              onAuthorBlocked={removeAuthor}
            />
          </li>
        ))}
      </ul>

      <div ref={sentinelRef} aria-hidden="true" />

      <div className="flex flex-col items-center gap-2 pb-2">
        {error ? (
          <p className="text-center text-sm font-semibold text-danger" role="alert">
            {error}
          </p>
        ) : null}
        {cursor ? (
          <Button variant="secondary" onClick={() => void loadMore()} loading={loading} loadingText="Chargement…">
            {error ? 'Réessayer' : 'Voir plus'}
          </Button>
        ) : posts.length > 0 ? (
          <p className="py-2 text-sm text-muted">Tu as tout vu. Reviens plus tard pour la suite.</p>
        ) : null}
      </div>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </div>
  )
}
