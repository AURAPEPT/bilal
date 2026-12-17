'use client'

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react'
import { Check, Film, ImagePlus, Lock, Send, X } from 'lucide-react'
import { Button, CATEGORY_HINTS, CATEGORY_ICONS, CATEGORY_LABELS, Field, Select, Spinner, Textarea, useToast } from '@/components/ui'
import { LIMITS } from '@/config/policy'
import { Constants } from '@/lib/database.types'
import { createPost } from '@/lib/actions/posts'
import { humanizeError } from '@/lib/errors'
import { MEDIA_LIMITS, uploadMedia, validateMedia, type UploadedMedia } from '@/lib/media/upload'
import { createClient } from '@/lib/supabase/client'
import type { PostCategory, PostVisibility } from '@/lib/posts/types'
import { cn } from '@/lib/cn'

export type PostComposerProps = {
  /** Publier dans un groupe (membres actifs seulement : la base le vérifie). */
  communityId?: string
  /** Ouvre et focalise le composeur au montage (ex. /fil?compose=1). */
  autoFocus?: boolean
  /** Appelé après une publication réussie. */
  onPosted?: () => void
}

type Draft = {
  key: string
  file: File
  kind: 'image' | 'video'
  previewUrl: string
  status: 'idle' | 'uploading' | 'done' | 'error'
}

const ACCEPT = MEDIA_LIMITS['post-media'].types.join(',')
/** Classes littérales (Tailwind ne détecte pas les noms construits dynamiquement). */
const CATEGORY_SELECTED: Record<PostCategory, string> = {
  tip: 'bg-tip text-sticker-ink',
  discut: 'bg-discut text-sticker-ink',
  sortie: 'bg-sortie text-sticker-ink',
  moral: 'bg-moral text-sticker-ink',
}

const VISIBILITY_OPTIONS: { value: PostVisibility; label: string }[] = [
  { value: 'public', label: 'Tout le monde (membres connectés)' },
  { value: 'friends', label: 'Mes amis seulement' },
]

/** Supprime des fichiers déjà envoyés (dossier de l'utilisateur, RLS Storage). */
async function removeUploaded(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  try {
    await createClient().storage.from('post-media').remove(paths)
  } catch {
    // Sans gravité : fichiers orphelins, invisibles car rattachés à aucun post.
  }
}

export function PostComposer({ communityId, autoFocus = false, onPosted }: PostComposerProps) {
  const toast = useToast()
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [expanded, setExpanded] = useState(autoFocus)
  const [body, setBody] = useState('')
  const [category, setCategory] = useState<PostCategory>('discut')
  const [visibility, setVisibility] = useState<PostVisibility>('public')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [mediaError, setMediaError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'posting'>('idle')
  const [status, setStatus] = useState('')

  const busy = phase !== 'idle'
  const hasVideo = drafts.some((d) => d.kind === 'video')
  const canAddMedia = !busy && !hasVideo && drafts.length < LIMITS.postMedia
  const trimmed = body.trim()
  const canSubmit = !busy && (trimmed.length > 0 || drafts.length > 0) && body.length <= LIMITS.postBody

  // Focus au montage (?compose=1) : on amène aussi le composeur à l'écran.
  useEffect(() => {
    if (!autoFocus) return
    const node = textareaRef.current
    if (!node) return
    node.focus({ preventScroll: true })
    node.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [autoFocus])

  // Libère les aperçus (URL blob:) au démontage.
  const draftsRef = useRef(drafts)
  useEffect(() => {
    draftsRef.current = drafts
  }, [drafts])
  useEffect(() => () => draftsRef.current.forEach((d) => URL.revokeObjectURL(d.previewUrl)), [])

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = '' // permet de re-choisir le même fichier
    if (files.length === 0) return
    setMediaError(null)

    const next = [...drafts]
    const problems: string[] = []
    for (const file of files) {
      const check = validateMedia(file, 'post-media')
      if (!check.ok) {
        problems.push(`${file.name} : ${check.error}`)
        continue
      }
      if (check.kind === 'video') {
        if (next.length > 0) {
          problems.push('Une vidéo se publie seule : retire les photos pour l’ajouter.')
          continue
        }
      } else if (next.some((d) => d.kind === 'video')) {
        problems.push('Une vidéo se publie seule : retire-la pour ajouter des photos.')
        continue
      }
      if (next.length >= LIMITS.postMedia) {
        problems.push(`${LIMITS.postMedia} photos maximum par post.`)
        break
      }
      next.push({
        key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
        file,
        kind: check.kind,
        previewUrl: URL.createObjectURL(file),
        status: 'idle',
      })
      if (check.kind === 'video') break
    }
    setDrafts(next)
    if (problems.length > 0) setMediaError([...new Set(problems)].join(' '))
    setExpanded(true)
  }

  function removeDraft(key: string) {
    setDrafts((current) => {
      const draft = current.find((d) => d.key === key)
      if (draft) URL.revokeObjectURL(draft.previewUrl)
      return current.filter((d) => d.key !== key)
    })
    setMediaError(null)
  }

  function reset() {
    drafts.forEach((d) => URL.revokeObjectURL(d.previewUrl))
    setDrafts([])
    setBody('')
    setCategory('discut')
    setVisibility('public')
    setError(null)
    setMediaError(null)
    setExpanded(false)
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!canSubmit) {
      if (trimmed.length === 0 && drafts.length === 0) {
        setError('Écris quelque chose ou ajoute une photo avant de poster.')
        textareaRef.current?.focus()
      }
      return
    }
    setError(null)

    // 1. Envoi des médias (photos réencodées sans EXIF/GPS par uploadMedia).
    const uploaded: UploadedMedia[] = []
    if (drafts.length > 0) {
      setPhase('uploading')
      setDrafts((current) => current.map((d) => ({ ...d, status: 'uploading' })))
      let done = 0
      setStatus(`Envoi des médias : 0 sur ${drafts.length}…`)
      const results = await Promise.allSettled(
        drafts.map(async (draft) => {
          try {
            const media = await uploadMedia('post-media', draft.file)
            setDrafts((current) => current.map((d) => (d.key === draft.key ? { ...d, status: 'done' } : d)))
            done += 1
            setStatus(`Envoi des médias : ${done} sur ${drafts.length}…`)
            return media
          } catch (e) {
            setDrafts((current) => current.map((d) => (d.key === draft.key ? { ...d, status: 'error' } : d)))
            throw e
          }
        }),
      )
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
      for (const r of results) if (r.status === 'fulfilled') uploaded.push(r.value)
      if (failed) {
        await removeUploaded(uploaded.map((m) => m.path))
        const reason = failed.reason
        setError(reason instanceof Error && reason.message ? reason.message : humanizeError(reason))
        setDrafts((current) => current.map((d) => (d.status === 'error' ? d : { ...d, status: 'idle' })))
        setPhase('idle')
        setStatus('')
        return
      }
    }

    // 2. Publication (le serveur revalide tout et supprime les fichiers en cas d'échec).
    setPhase('posting')
    setStatus('Publication…')
    try {
      const result = await createPost({
        body,
        category,
        visibility: communityId ? 'public' : visibility,
        communityId: communityId ?? null,
        media: uploaded.map((m) => ({ path: m.path, kind: m.kind, width: m.width ?? null, height: m.height ?? null })),
      })
      if (!result.ok) {
        setError(result.error)
        setDrafts((current) => current.map((d) => ({ ...d, status: 'idle' })))
        return
      }
      reset()
      setStatus('Post publié.')
      toast.success('Post publié')
      onPosted?.()
    } catch (e) {
      await removeUploaded(uploaded.map((m) => m.path))
      setError(humanizeError(e))
      setDrafts((current) => current.map((d) => ({ ...d, status: 'idle' })))
    } finally {
      setPhase('idle')
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void submit()
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={submit}
      noValidate
      aria-label={communityId ? 'Publier dans le groupe' : 'Publier un post'}
      className="rounded-card border border-line bg-surface p-4 shadow-card sm:p-5"
    >
      <Field label="Ton post" hideLabel error={error ?? undefined}>
        <Textarea
          ref={textareaRef}
          name="body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onFocus={() => setExpanded(true)}
          onKeyDown={onKeyDown}
          maxLength={LIMITS.postBody}
          showCount={expanded}
          rows={expanded ? 3 : 1}
          disabled={busy}
          placeholder="Une astuce, une question, un coup de mou…"
          className="text-base"
        />
      </Field>

      {drafts.length > 0 ? (
        <ul
          className={cn('mt-3 grid gap-2', drafts.length === 1 ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4')}
          aria-label="Médias à publier"
        >
          {drafts.map((draft, index) => (
            <li
              key={draft.key}
              className={cn(
                'relative overflow-hidden rounded-sticker border border-line bg-surface-2',
                drafts.length === 1 ? 'aspect-video' : 'aspect-square',
              )}
            >
              {draft.kind === 'video' ? (
                <video src={draft.previewUrl} muted playsInline preload="metadata" className="size-full object-contain" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:)
                <img src={draft.previewUrl} alt="" className="size-full object-cover" />
              )}
              <span className="sr-only">
                {draft.kind === 'video' ? 'Vidéo' : `Photo ${index + 1}`} : {draft.file.name}
              </span>
              {draft.status === 'uploading' ? (
                <span className="absolute inset-0 flex items-center justify-center bg-overlay/60">
                  <Spinner label={`Envoi de ${draft.file.name}…`} />
                </span>
              ) : null}
              {draft.status === 'done' ? (
                <span className="absolute bottom-1.5 left-1.5 flex size-7 items-center justify-center rounded-full bg-success text-bg">
                  <Check className="size-4" aria-hidden="true" />
                  <span className="sr-only">Envoyé</span>
                </span>
              ) : null}
              {draft.status === 'error' ? (
                <span className="absolute inset-x-1.5 bottom-1.5 rounded-sticker bg-danger px-2 py-1 text-xs font-bold text-danger-ink">
                  Échec de l’envoi
                </span>
              ) : null}
              {!busy ? (
                <button
                  type="button"
                  onClick={() => removeDraft(draft.key)}
                  className="absolute right-1.5 top-1.5 flex size-9 items-center justify-center rounded-full bg-overlay/80 text-ink shadow-pop transition-transform hover:scale-105"
                  aria-label={`Retirer ${draft.kind === 'video' ? 'la vidéo' : `la photo ${index + 1}`}`}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {mediaError ? (
        <p className="mt-2 text-sm font-semibold text-danger" role="alert">
          {mediaError}
        </p>
      ) : null}

      {expanded ? (
        <div className="mt-4 flex flex-col gap-4">
          <fieldset>
            <legend className="mb-2 text-sm font-bold">Catégorie</legend>
            <div className="flex flex-wrap gap-2">
              {Constants.public.Enums.post_category.map((value) => {
                const Icon = CATEGORY_ICONS[value]
                const checked = category === value
                return (
                  <label key={value} className="relative" title={CATEGORY_HINTS[value]}>
                    <input
                      type="radio"
                      name={`${id}-category`}
                      value={value}
                      checked={checked}
                      onChange={() => setCategory(value)}
                      disabled={busy}
                      className="peer sr-only"
                    />
                    <span
                      className={cn(
                        'inline-flex h-10 cursor-pointer select-none items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors',
                        'peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
                        checked
                          ? cn('border-transparent', CATEGORY_SELECTED[value])
                          : 'border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2',
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      {CATEGORY_LABELS[value]}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {communityId ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              Publié dans ce groupe : visible par celles et ceux qui peuvent voir le groupe.
            </p>
          ) : (
            <Field label="Qui peut voir ton post ?">
              <Select
                name="visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as PostVisibility)}
                options={VISIBILITY_OPTIONS}
                disabled={busy}
              />
            </Field>
          )}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          id={`${id}-files`}
          type="file"
          accept={ACCEPT}
          multiple
          onChange={addFiles}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={hasVideo ? Film : ImagePlus}
          onClick={() => fileRef.current?.click()}
          disabled={!canAddMedia}
          aria-describedby={`${id}-media-hint`}
        >
          Photo ou vidéo
        </Button>
        <span id={`${id}-media-hint`} className="sr-only">
          Jusqu’à 4 photos, ou une seule vidéo de 50 Mo maximum. Les données de localisation des photos sont supprimées.
        </span>
        {expanded && (body.length > 0 || drafts.length > 0) && !busy ? (
          <Button type="button" variant="ghost" size="sm" onClick={reset}>
            Effacer
          </Button>
        ) : null}
        <Button
          type="submit"
          icon={Send}
          className="ml-auto"
          loading={busy}
          loadingText={phase === 'uploading' ? 'Envoi des médias…' : 'Publication…'}
          disabled={!canSubmit && !busy}
        >
          Poster
        </Button>
      </div>

      <p className="sr-only" aria-live="polite">
        {status}
      </p>
    </form>
  )
}
