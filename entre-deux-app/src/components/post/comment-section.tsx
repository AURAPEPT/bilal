'use client'

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { Flag, MessageCircle, Send, Trash2 } from 'lucide-react'
import {
  Avatar,
  Button,
  ConfirmDialog,
  DropdownMenu,
  EmptyState,
  Field,
  RelativeTime,
  Textarea,
  useToast,
  type DropdownMenuItem,
} from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { addComment, deleteComment, loadMoreComments } from '@/lib/actions/comments'
import { humanizeError } from '@/lib/errors'
import type { CommentCursor, CommentView } from '@/lib/posts/types'
import { ReportDialog } from '@/components/report/report-dialog'
import { RichText } from './rich-text'

export type CommentSectionProps = {
  postId: string
  initial: CommentView[]
  nextCursor: CommentCursor | null
  /** Nombre total (compteur du post) pour le titre. */
  total: number
}

export function CommentSection({ postId, initial, nextCursor, total }: CommentSectionProps) {
  const toast = useToast()
  const id = useId()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [comments, setComments] = useState(initial)
  const [cursor, setCursor] = useState(nextCursor)
  const [count, setCount] = useState(total)
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')

  async function loadMore() {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    setLoadError(null)
    try {
      const result = await loadMoreComments(postId, cursor)
      if (!result.ok) {
        setLoadError(result.error)
        return
      }
      setComments((current) => {
        const seen = new Set(current.map((c) => c.id))
        return [...current, ...result.data.comments.filter((c) => !seen.has(c.id))]
      })
      setCursor(result.data.nextCursor)
      setAnnounce(`${result.data.comments.length} commentaires chargés.`)
    } catch (e) {
      setLoadError(humanizeError(e))
    } finally {
      setLoadingMore(false)
    }
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (sending) return
    const text = body.trim()
    if (!text) {
      setFormError('Écris ton commentaire avant de l’envoyer.')
      textareaRef.current?.focus()
      return
    }
    setSending(true)
    setFormError(null)
    try {
      const result = await addComment(postId, text)
      if (!result.ok) {
        setFormError(result.error)
        textareaRef.current?.focus()
        return
      }
      setComments((current) => [...current.filter((c) => c.id !== result.data.id), result.data])
      setCount((n) => n + 1)
      setBody('')
      setAnnounce('Commentaire publié.')
    } catch (e) {
      setFormError(humanizeError(e))
    } finally {
      setSending(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void submit()
    }
  }

  function removed(commentId: string) {
    setComments((current) => current.filter((c) => c.id !== commentId))
    setCount((n) => Math.max(0, n - 1))
    toast.success('Commentaire supprimé')
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <h2 id={`${id}-title`} className="text-lg font-bold">
        Commentaires <span className="font-normal tabular-nums text-muted">({count})</span>
      </h2>

      {comments.length === 0 && !cursor ? (
        <EmptyState
          icon={MessageCircle}
          tone="sky"
          size="sm"
          title="Pas encore de commentaire"
          description="Un conseil, un encouragement, une question : lance la discussion."
        />
      ) : (
        <ol className="flex flex-col gap-3" aria-label="Commentaires, du plus ancien au plus récent">
          {comments.map((comment) => (
            <CommentItem key={comment.id} comment={comment} onRemoved={removed} />
          ))}
        </ol>
      )}

      {cursor || loadError ? (
        <div className="flex flex-col items-center gap-2">
          {loadError ? (
            <p className="text-sm font-semibold text-danger" role="alert">
              {loadError}
            </p>
          ) : null}
          {cursor ? (
            <Button variant="secondary" size="sm" onClick={loadMore} loading={loadingMore} loadingText="Chargement…">
              {loadError ? 'Réessayer' : 'Voir les commentaires suivants'}
            </Button>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={submit} noValidate className="rounded-card border border-line bg-surface p-4 shadow-card">
        <Field label="Ton commentaire" hideLabel error={formError ?? undefined}>
          <Textarea
            ref={textareaRef}
            name="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={onKeyDown}
            maxLength={LIMITS.commentBody}
            showCount
            rows={2}
            disabled={sending}
            placeholder="Ajoute un commentaire bienveillant…"
          />
        </Field>
        <div className="mt-3 flex justify-end">
          <Button type="submit" icon={Send} loading={sending} loadingText="Envoi…" disabled={!body.trim() && !sending}>
            Commenter
          </Button>
        </div>
      </form>

      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
    </section>
  )
}

function CommentItem({ comment, onRemoved }: { comment: CommentView; onRemoved: (id: string) => void }) {
  const toast = useToast()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const author = comment.author
  const name = author?.display_name ?? 'Compte supprimé'

  const items: DropdownMenuItem[] = [
    ...(comment.can_delete
      ? [{ label: 'Supprimer le commentaire', icon: Trash2, tone: 'danger' as const, onSelect: () => setConfirmDelete(true) }]
      : []),
    ...(!comment.is_mine ? [{ label: 'Signaler le commentaire', icon: Flag, onSelect: () => setReportOpen(true) }] : []),
  ]

  return (
    <li className="flex gap-3 animate-rise-in">
      {author ? (
        <Link href={`/u/${author.username}`} className="shrink-0 self-start rounded-[35%]" tabIndex={-1} aria-hidden="true">
          <Avatar src={author.avatar_url} name={name} seed={author.username} size="sm" decorative />
        </Link>
      ) : (
        <Avatar name="?" seed="compte-supprime" size="sm" decorative className="shrink-0 self-start" />
      )}
      <article className="min-w-0 flex-1 rounded-card bg-surface-2 px-4 py-3" aria-label={`Commentaire de ${name}`}>
        <div className="flex items-start gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 text-sm">
            {author ? (
              <Link href={`/u/${author.username}`} className="truncate font-bold hover:underline">
                {name}
              </Link>
            ) : (
              <span className="font-bold text-muted">Compte supprimé</span>
            )}
            <span className="text-muted">
              <RelativeTime date={comment.created_at} variant="compact" />
            </span>
          </p>
          {items.length > 0 ? (
            <DropdownMenu label={`Options du commentaire de ${name}`} items={items} align="end" className="-my-1.5 -mr-2" />
          ) : null}
        </div>
        <RichText text={comment.body} className="mt-1 text-[0.9375rem] leading-relaxed" />
      </article>

      {comment.can_delete ? (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Supprimer ce commentaire ?"
          description="Il disparaîtra pour tout le monde. Impossible de revenir en arrière."
          confirmLabel="Supprimer le commentaire"
          cancelLabel="Garder le commentaire"
          tone="danger"
          onConfirm={async () => {
            const result = await deleteComment(comment.id)
            if (!result.ok) {
              toast.error('Suppression impossible', result.error)
              return false
            }
            onRemoved(comment.id)
          }}
        />
      ) : null}
      {!comment.is_mine ? (
        <ReportDialog
          open={reportOpen}
          onOpenChange={setReportOpen}
          targetType="comment"
          targetId={comment.id}
          targetLabel={author ? `le commentaire de ${name}` : 'ce commentaire'}
        />
      ) : null}
    </li>
  )
}
