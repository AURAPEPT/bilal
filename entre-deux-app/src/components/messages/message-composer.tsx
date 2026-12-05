'use client'

import { useEffect, useId, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { ImagePlus, SendHorizontal, X } from 'lucide-react'
import { IconButton, Textarea, joinIds } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { cn } from '@/lib/cn'
import { MEDIA_LIMITS, validateMedia } from '@/lib/media/upload'

export type ComposerDraft = { body: string; file: File | null }

const ACCEPTED_TYPES = MEDIA_LIMITS['message-media'].types.join(',')
/** Le compteur de caractères n'apparaît qu'à l'approche de la limite. */
const COUNTER_FROM = LIMITS.messageBody - 200

/**
 * Entrée envoie sur ordinateur ; sur écran tactile sans clavier physique, Entrée va à
 * la ligne (on envoie avec le bouton). Maj+Entrée : nouvelle ligne ; Ctrl/Cmd+Entrée : envoi.
 */
function enterSends(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return !(window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches)
}

/** Composeur d'un message : texte (2000 caractères max) et/ou une photo. */
export function MessageComposer({
  onSend,
  placeholder,
  autoFocus = false,
}: {
  /** Appelé avec le texte nettoyé (bords) et la photo éventuelle ; le composeur se vide aussitôt. */
  onSend: (draft: ComposerDraft) => void
  placeholder: string
  autoFocus?: boolean
}) {
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const counterId = useId()

  // Libère l'aperçu local (objet Blob) quand il change ou au démontage.
  useEffect(() => {
    if (!preview) return
    return () => URL.revokeObjectURL(preview)
  }, [preview])

  // Ordinateur : le champ reçoit le focus à l'ouverture (pas sur mobile : clavier intempestif).
  useEffect(() => {
    if (autoFocus && enterSends()) textareaRef.current?.focus({ preventScroll: true })
  }, [autoFocus])

  const trimmed = body.trim()
  const canSend = trimmed.length > 0 || file !== null
  const showCounter = body.length >= COUNTER_FROM

  function attach(next: File) {
    const check = validateMedia(next, 'message-media')
    if (!check.ok) {
      setError(check.error)
      return
    }
    if (check.kind !== 'image') {
      setError('Ce type de fichier n’est pas accepté. Choisis une photo (JPEG, PNG, WebP ou GIF).')
      return
    }
    setFile(next)
    setPreview(URL.createObjectURL(next))
    setError(null)
  }

  function removeFile() {
    setFile(null)
    setPreview(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!canSend) return
    if (body.length > LIMITS.messageBody) {
      setError(`Ton message fait ${LIMITS.messageBody} caractères maximum.`)
      return
    }
    onSend({ body: trimmed, file })
    setBody('')
    removeFile()
    setError(null)
    textareaRef.current?.focus({ preventScroll: true })
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      submit()
      return
    }
    if (event.shiftKey || event.altKey || !enterSends()) return
    event.preventDefault()
    submit()
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const image = Array.from(event.clipboardData.files).find((f) => f.type.startsWith('image/'))
    if (!image || event.clipboardData.getData('text/plain')) return
    event.preventDefault()
    attach(image)
  }

  return (
    <form
      onSubmit={submit}
      className="shrink-0 border-t border-line bg-surface px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:px-4"
    >
      {preview ? (
        <div className="mb-2 px-1">
          <div className="relative inline-block">
            {/* Aperçu local (objet Blob) avant envoi. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Photo prête à être envoyée" className="size-20 rounded-2xl border border-line object-cover" />
            <IconButton
              icon={X}
              label="Retirer la photo"
              size="sm"
              variant="secondary"
              onClick={removeFile}
              className="absolute -top-2 -right-2 shadow-card"
            />
          </div>
        </div>
      ) : null}

      <div className="flex items-end gap-1">
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const next = event.target.files?.[0]
            if (next) attach(next)
          }}
        />
        <IconButton
          icon={ImagePlus}
          label={file ? 'Changer la photo' : 'Ajouter une photo'}
          onClick={() => fileInputRef.current?.click()}
          className="shrink-0 text-muted hover:text-ink"
        />
        {/* flex-1 : sans lui, le champ (field-sizing: content) prend la largeur du texte indicatif. */}
        <div className="min-w-0 flex-1">
          <Textarea
            ref={textareaRef}
            rows={1}
            value={body}
            onChange={(event) => {
              setBody(event.target.value)
              if (error) setError(null)
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            maxLength={LIMITS.messageBody}
            placeholder={placeholder}
            aria-label="Ton message"
            aria-describedby={joinIds(error ? errorId : null, showCounter ? counterId : null)}
            invalid={Boolean(error)}
            autoComplete="off"
            className="max-h-40 min-h-11 resize-none rounded-[1.375rem] px-4 py-2.5 leading-snug"
          />
        </div>
        <IconButton
          type="submit"
          icon={SendHorizontal}
          label="Envoyer"
          variant="primary"
          disabled={!canSend}
          className="shrink-0 disabled:opacity-40"
        />
      </div>

      {error || showCounter ? (
        <div className="flex items-start justify-between gap-3 px-2 pt-1">
          {error ? (
            <p id={errorId} role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          ) : (
            <span />
          )}
          {showCounter ? (
            <p
              id={counterId}
              className={cn(
                'shrink-0 text-xs font-medium tabular-nums text-muted',
                body.length >= LIMITS.messageBody && 'text-danger',
              )}
            >
              <span className="sr-only">Caractères utilisés : </span>
              {body.length} / {LIMITS.messageBody}
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  )
}
