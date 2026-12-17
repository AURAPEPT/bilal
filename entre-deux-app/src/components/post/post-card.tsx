'use client'

import { useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Flag, Heart, Link2, MessageCircle, Share2, Trash2, Users, UserX } from 'lucide-react'
import {
  Avatar,
  Badge,
  Card,
  CategoryBadge,
  ConfirmDialog,
  DropdownMenu,
  MediaGrid,
  RelativeTime,
  useToast,
  type DropdownMenuItem,
} from '@/components/ui'
import { blockAuthor, deletePost, setPostLike } from '@/lib/actions/posts'
import { humanizeError } from '@/lib/errors'
import type { PostView } from '@/lib/posts/types'
import { cn } from '@/lib/cn'
import { ReportDialog } from '@/components/report/report-dialog'
import { OutingBar } from './outing-bar'
import { RichText } from './rich-text'
import { ShareFallbackDialog, copyText } from './share'

export type PostCardProps = {
  post: PostView
  viewerId: string
  /** Affiche le groupe du post (fil d'un profil, recherche…). */
  showCommunity?: boolean
  /** Appelé après suppression (la liste retire la carte). Sans lui : retour au fil. */
  onRemoved?: (postId: string) => void
  /** Appelé après blocage de l'auteur (la liste retire ses posts). */
  onAuthorBlocked?: (authorId: string) => void
  /** Page du post : texte complet, pas de lien « commentaires » vers soi-même. */
  detail?: boolean
}

const LONG_POST = 420

export function PostCard({ post, viewerId, showCommunity = false, onRemoved, onAuthorBlocked, detail = false }: PostCardProps) {
  const router = useRouter()
  const toast = useToast()
  const author = post.author
  const name = author?.display_name ?? 'Compte supprimé'
  const isMine = post.is_mine || (author !== null && author.id === viewerId)
  const postHref = `/post/${post.id}`

  // Like optimiste : état local, envoi de l'état voulu (idempotent), retour arrière si erreur.
  const [liked, setLiked] = useState(post.liked_by_me)
  const [likeCount, setLikeCount] = useState(post.like_count)
  const [wiggle, setWiggle] = useState(false)
  const likeSeq = useRef(0)

  const [expanded, setExpanded] = useState(detail)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmBlock, setConfirmBlock] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [removed, setRemoved] = useState(false)
  const [, startTransition] = useTransition()

  function toggleLike() {
    const next = !liked
    const previous = { liked, likeCount }
    const seq = ++likeSeq.current
    setLiked(next)
    setLikeCount((n) => Math.max(0, n + (next ? 1 : -1)))
    if (next) setWiggle(true)
    startTransition(async () => {
      let message: string | null = null
      try {
        const result = await setPostLike(post.id, next)
        if (!result.ok) message = result.error
      } catch (error) {
        message = humanizeError(error)
      }
      // Seul le dernier clic compte : un ancien échec ne doit pas écraser un clic plus récent.
      if (message && seq === likeSeq.current) {
        setLiked(previous.liked)
        setLikeCount(previous.likeCount)
        toast.error('J’aime non enregistré', message)
      }
    })
  }

  async function share() {
    const url = `${window.location.origin}${postHref}`
    if (await copyText(url)) toast.success('Lien copié', 'Colle-le où tu veux pour partager ce post.')
    else setShareUrl(url)
  }

  const isLong = post.body.length > LONG_POST || post.body.split('\n').length > 8
  const authorLabel = author ? `@${author.username}` : 'ce compte'

  const menuItems: DropdownMenuItem[] = isMine
    ? [
        { label: 'Copier le lien', icon: Link2, onSelect: share },
        { separator: true },
        { label: 'Supprimer le post', icon: Trash2, tone: 'danger', onSelect: () => setConfirmDelete(true) },
      ]
    : [
        { label: 'Copier le lien', icon: Link2, onSelect: share },
        { separator: true },
        { label: 'Signaler le post', icon: Flag, onSelect: () => setReportOpen(true) },
        ...(author
          ? [{ label: `Bloquer ${authorLabel}`, icon: UserX, tone: 'danger' as const, onSelect: () => setConfirmBlock(true) }]
          : []),
      ]

  if (removed) return null

  return (
    <Card as="article" padding="none" className="animate-rise-in overflow-hidden" aria-label={`Post de ${name}`}>
      <header className="flex items-start gap-3 px-4 pt-4 sm:px-5">
        {author ? (
          <Link href={`/u/${author.username}`} className="shrink-0 rounded-[35%]" tabIndex={-1} aria-hidden="true">
            <Avatar src={author.avatar_url} name={name} seed={author.username} size="md" decorative />
          </Link>
        ) : (
          <Avatar name="?" seed="compte-supprime" size="md" decorative />
        )}
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 leading-snug">
            {author ? (
              <Link href={`/u/${author.username}`} className="truncate font-bold hover:underline">
                {name}
              </Link>
            ) : (
              <span className="font-bold text-muted">Compte supprimé</span>
            )}
            {author ? <span className="truncate text-sm text-muted">@{author.username}</span> : null}
          </p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
            <Link href={postHref} className="hover:underline">
              <RelativeTime date={post.created_at} />
            </Link>
            {post.edited_at ? <span aria-label="Post modifié">· modifié</span> : null}
            {showCommunity && post.community ? (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  dans{' '}
                  <Link href={`/groupes/${post.community.slug}`} className="font-semibold text-ink hover:underline">
                    {post.community.name}
                  </Link>
                </span>
              </>
            ) : null}
          </p>
        </div>
        <DropdownMenu label={`Options du post de ${name}`} items={menuItems} align="end" />
      </header>

      <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3 sm:px-5">
        <CategoryBadge category={post.category} size="sm" />
        {post.visibility === 'friends' ? (
          <Badge size="sm" icon={Users}>
            Amis<span className="sr-only"> : visible par les amis seulement</span>
          </Badge>
        ) : null}
      </div>

      {post.body ? (
        <div className="px-4 pt-2.5 sm:px-5">
          <RichText
            text={post.body}
            className={cn('text-[0.9375rem] leading-relaxed sm:text-base', !expanded && isLong && 'line-clamp-[8]')}
          />
          {!expanded && isLong ? (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="tap-target mt-1 text-sm font-bold text-accent-text hover:underline"
            >
              Lire la suite
            </button>
          ) : null}
        </div>
      ) : null}

      {post.media.length > 0 ? (
        <div className="px-4 pt-3 sm:px-5">
          <MediaGrid
            items={post.media.map((m) => ({ url: m.url, kind: m.kind, width: m.width, height: m.height }))}
            label={post.media[0]?.kind === 'video' ? `Vidéo de ${name}` : `Photo de ${name}`}
          />
        </div>
      ) : null}

      {post.category === 'sortie' ? <OutingBar post={post} detail={detail} /> : null}

      <footer className="mt-2 flex items-center gap-1 px-2 pb-2 sm:px-3">
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={liked}
          aria-label={`J’aime, ${likeCount} ${likeCount > 1 ? 'mentions' : 'mention'}`}
          className={cn(
            'inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold tabular-nums transition-colors',
            liked ? 'text-accent-text hover:bg-accent-soft' : 'text-muted hover:bg-surface-2 hover:text-ink',
          )}
        >
          <Heart
            className={cn('size-5', liked && 'fill-current', wiggle && 'animate-wiggle')}
            onAnimationEnd={() => setWiggle(false)}
            aria-hidden="true"
          />
          <span aria-hidden="true">{likeCount}</span>
        </button>

        {detail ? (
          <span className="inline-flex h-11 items-center gap-1.5 px-3 text-sm font-semibold tabular-nums text-muted">
            <MessageCircle className="size-5" aria-hidden="true" />
            <span>
              {post.comment_count}
              <span className="sr-only"> {post.comment_count > 1 ? 'commentaires' : 'commentaire'}</span>
            </span>
          </span>
        ) : (
          <Link
            href={postHref}
            aria-label={
              post.comment_count === 0
                ? // Le chiffre affiché (0) doit figurer dans le nom accessible (WCAG 2.5.3),
                  // hors parenthèses : axe ignore le texte entre parenthèses.
                  'Commenter, 0 commentaire'
                : `Voir les ${post.comment_count} ${post.comment_count > 1 ? 'commentaires' : 'commentaire'}`
            }
            className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold tabular-nums text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <MessageCircle className="size-5" aria-hidden="true" />
            <span aria-hidden="true">{post.comment_count}</span>
          </Link>
        )}

        <button
          type="button"
          onClick={share}
          className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Share2 className="size-5" aria-hidden="true" />
          <span>Partager</span>
        </button>
      </footer>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Supprimer ce post ?"
        description="Il disparaîtra pour tout le monde, avec ses commentaires. Impossible de revenir en arrière."
        confirmLabel="Supprimer le post"
        cancelLabel="Garder le post"
        tone="danger"
        onConfirm={async () => {
          const result = await deletePost(post.id)
          if (!result.ok) {
            toast.error('Suppression impossible', result.error)
            return false
          }
          toast.success('Post supprimé')
          if (onRemoved) onRemoved(post.id)
          else if (detail) router.replace('/fil')
          else {
            setRemoved(true)
            router.refresh()
          }
        }}
      />

      {author ? (
        <ConfirmDialog
          open={confirmBlock}
          onOpenChange={setConfirmBlock}
          title={`Bloquer ${authorLabel} ?`}
          description="Cette personne ne pourra plus voir ton profil ni t’écrire, et tu ne verras plus ses posts. Elle ne sera pas prévenue. Tu peux la débloquer dans tes paramètres."
          confirmLabel={`Bloquer ${authorLabel}`}
          tone="danger"
          onConfirm={async () => {
            const result = await blockAuthor(author.id)
            if (!result.ok) {
              toast.error('Blocage impossible', result.error)
              return false
            }
            toast.success(`${authorLabel} est bloqué·e`)
            if (onAuthorBlocked) onAuthorBlocked(author.id)
            else if (detail) router.replace('/fil')
            else setRemoved(true)
          }}
        />
      ) : null}

      <ReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        targetType="post"
        targetId={post.id}
        targetLabel={author ? `le post de ${name}` : 'ce post'}
      />
      <ShareFallbackDialog url={shareUrl} onClose={() => setShareUrl(null)} />
    </Card>
  )
}
