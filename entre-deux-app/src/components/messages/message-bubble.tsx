'use client'

import { useState, type ReactNode } from 'react'
import { Ban, Copy, Flag, ImageOff, RotateCcw, Trash2, X } from 'lucide-react'
import { Avatar, Button, DropdownMenu, Spinner, type DropdownMenuItem } from '@/components/ui'
import { cn } from '@/lib/cn'
import { formatMessageTime } from '@/lib/messages/format'
import { personName, type ChatPerson, type MessageView } from '@/lib/messages/types'
import { MessageText } from './message-text'

/** Élément du fil : message confirmé (éventuellement supprimé) ou envoi en cours / échoué. */
export type ChatItem =
  | {
      type: 'message'
      key: string
      message: MessageView
      /** Supprimé pendant la session (placeholder « Message supprimé »). */
      deleted?: boolean
      /** Reçu en temps réel, en attente des données complètes (photo signée, profil). */
      hydrating?: boolean
    }
  | {
      type: 'pending'
      key: string
      body: string
      file: File | null
      previewUrl: string | null
      created_at: string
      status: 'sending' | 'failed'
      error?: string
      /** Ligne reçue en temps réel pour cet envoi (le message existe déjà en base). */
      echo?: { id: string; created_at: string }
    }

export type BubblePosition = {
  /** Premier message d'une série (même expéditeur, < 5 min, même jour). */
  first: boolean
  /** Dernier message d'une série. */
  last: boolean
}

type MessageBubbleProps = {
  item: ChatItem
  mine: boolean
  isGroup: boolean
  sender: ChatPerson | null
  position: BubblePosition
  timeZone: string
  selected: boolean
  onSelect: () => void
  onOpenImage: (url: string) => void
  onMediaLoad: () => void
  onCopy: (text: string) => void
  onDelete: (message: MessageView) => void
  onReport: (message: MessageView) => void
  onRetry: (key: string) => void
  onDiscard: (key: string) => void
}

function bubbleShape(mine: boolean, { first, last }: BubblePosition) {
  return cn(
    'rounded-[1.25rem]',
    mine ? [!first && 'rounded-tr-md', !last && 'rounded-br-md'] : [!first && 'rounded-tl-md', !last && 'rounded-bl-md'],
  )
}

function MessageImage({
  url,
  alt,
  onOpen,
  onLoad,
}: {
  url: string
  alt: string
  onOpen: (url: string) => void
  onLoad: () => void
}) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <span className="flex items-center gap-2 px-3 py-2 text-sm text-muted">
        <ImageOff aria-hidden="true" className="size-4 shrink-0" />
        Photo indisponible
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(url)}
      className="block cursor-zoom-in overflow-hidden rounded-[1rem]"
      aria-label={`Agrandir la photo${alt ? ` (${alt})` : ''}`}
    >
      {/* URL signée Supabase (bucket privé, 1 h) : <img> natif. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onLoad={onLoad}
        onError={() => setFailed(true)}
        className="block max-h-80 w-auto max-w-full min-w-24 bg-surface-3 object-cover"
      />
    </button>
  )
}

/** Une ligne du fil de messages (bulle, photo, heure, actions). */
export function MessageBubble({
  item,
  mine,
  isGroup,
  sender,
  position,
  timeZone,
  selected,
  onSelect,
  onOpenImage,
  onMediaLoad,
  onCopy,
  onDelete,
  onReport,
  onRetry,
  onDiscard,
}: MessageBubbleProps) {
  const createdAt = item.type === 'message' ? item.message.created_at : item.created_at
  const time = formatMessageTime(createdAt, timeZone)
  const senderLabel = mine ? 'Toi' : personName(sender)
  const showSenderName = isGroup && !mine && position.first
  const showAvatar = isGroup && !mine

  let content: ReactNode
  let actions: DropdownMenuItem[] = []

  if (item.type === 'message' && item.deleted) {
    content = (
      <p
        className={cn(
          'flex items-center gap-1.5 border border-dashed border-line-strong px-3.5 py-2 text-sm italic text-muted',
          bubbleShape(mine, position),
        )}
      >
        <Ban aria-hidden="true" className="size-4 shrink-0" />
        Message supprimé
      </p>
    )
  } else {
    const body = item.type === 'message' ? item.message.body : item.body
    const media = item.type === 'message' ? item.message.media : null
    const pendingPreview = item.type === 'pending' ? item.previewUrl : null
    const hydrating = item.type === 'message' && item.hydrating
    const hasImage = Boolean(media) || Boolean(pendingPreview)

    content = (
      <div
        className={cn(
          'min-w-0 overflow-hidden',
          bubbleShape(mine, position),
          body ? (mine ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink') : null,
          hasImage && body ? 'p-1' : null,
          item.type === 'pending' && 'opacity-80',
        )}
      >
        {pendingPreview ? (
          // Aperçu local (objet Blob) de la photo en cours d'envoi.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pendingPreview}
            alt=""
            onLoad={onMediaLoad}
            className="block max-h-80 w-auto max-w-full min-w-24 rounded-[1rem] bg-surface-3 object-cover"
          />
        ) : media ? (
          media.url ? (
            <MessageImage url={media.url} alt={body ? '' : `photo envoyée par ${senderLabel}`} onOpen={onOpenImage} onLoad={onMediaLoad} />
          ) : hydrating ? (
            <span className="flex h-40 w-56 max-w-full items-center justify-center rounded-[1rem] bg-surface-3">
              <Spinner label="Chargement de la photo…" />
            </span>
          ) : (
            <span
              className={cn(
                'flex items-center gap-2 border border-line px-3 py-2 text-sm text-muted',
                bubbleShape(mine, position),
              )}
            >
              <ImageOff aria-hidden="true" className="size-4 shrink-0" />
              Photo indisponible
            </span>
          )
        ) : null}
        {body ? (
          <MessageText
            text={body}
            onAccent={mine}
            className={cn('px-3.5 py-2 text-[0.9375rem] leading-snug', hasImage && 'px-2.5 pt-1.5 pb-1.5')}
          />
        ) : null}
      </div>
    )

    if (item.type === 'message') {
      const message = item.message
      if (message.body) actions.push({ label: 'Copier le texte', icon: Copy, onSelect: () => onCopy(message.body) })
      if (mine) {
        actions = [
          ...actions,
          ...(actions.length > 0 ? [{ separator: true } as const] : []),
          { label: 'Supprimer le message', icon: Trash2, tone: 'danger', onSelect: () => onDelete(message) },
        ]
      } else {
        actions = [
          ...actions,
          ...(actions.length > 0 ? [{ separator: true } as const] : []),
          { label: 'Signaler le message', icon: Flag, onSelect: () => onReport(message) },
        ]
      }
    }
  }

  return (
    <li
      id={item.type === 'message' ? `message-${item.message.id}` : undefined}
      className={cn('flex items-end gap-2 px-3 md:px-5', mine ? 'justify-end' : 'justify-start', position.first ? 'mt-3' : 'mt-0.5')}
    >
      {showAvatar ? (
        <span className="w-8 shrink-0">
          {position.last ? (
            <Avatar src={sender?.avatar_url} name={senderLabel} seed={sender?.username} size="sm" decorative />
          ) : null}
        </span>
      ) : null}

      <div className={cn('group/msg flex min-w-0 max-w-[82%] flex-col sm:max-w-[70%]', mine ? 'items-end' : 'items-start')}>
        {showSenderName ? (
          <p aria-hidden="true" className="mb-1 px-3 text-xs font-bold text-muted">
            {senderLabel}
          </p>
        ) : null}

        <div className={cn('flex min-w-0 max-w-full items-center gap-1', mine ? 'flex-row-reverse' : 'flex-row')}>
          {/* Toucher la bulle affiche l'heure et le menu (mobile) ; ils restent accessibles au clavier. */}
          <div className="min-w-0" onClick={onSelect}>
            <span className="sr-only">
              {senderLabel}, {time} :
            </span>
            {content}
          </div>
          {actions.length > 0 ? (
            <DropdownMenu
              label={`Options du message de ${senderLabel} (${time})`}
              items={actions}
              align={mine ? 'end' : 'start'}
              className={cn(
                'shrink-0 transition-opacity duration-150',
                selected ? 'opacity-100' : 'opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100',
              )}
            />
          ) : null}
        </div>

        {item.type === 'pending' ? (
          item.status === 'sending' ? (
            <p className="mt-1 flex items-center gap-1.5 px-2 text-xs text-muted">
              <Spinner size="xs" label={null} />
              Envoi…
            </p>
          ) : (
            <div className="mt-1 flex flex-col items-end gap-1 px-1">
              <p role="alert" className="text-xs font-semibold text-danger">
                Pas envoyé{item.error ? ` : ${item.error}` : ''}
              </p>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onRetry(item.key)}>
                  Réessayer
                </Button>
                <Button size="sm" variant="ghost" icon={X} onClick={() => onDiscard(item.key)}>
                  Annuler
                </Button>
              </div>
            </div>
          )
        ) : position.last || selected ? (
          <p aria-hidden="true" className="mt-1 px-2 text-[0.6875rem] tabular-nums text-muted">
            <time dateTime={createdAt}>{time}</time>
          </p>
        ) : null}
      </div>
    </li>
  )
}
