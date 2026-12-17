'use client'

import { useId, useRef, useState } from 'react'
import { Camera, CircleAlert, Trash2 } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { avatarUrl } from '@/lib/media/avatar'
import { uploadMedia } from '@/lib/media/upload'
import { createClient } from '@/lib/supabase/client'

export type AvatarFieldProps = {
  /** avatar_path enregistré (null : pas de photo). */
  initialPath: string | null
  /** Nom affiché (initiales quand il n'y a pas de photo). */
  name: string
  /** Graine de couleur des initiales (identifiant ou pseudo). */
  seed?: string
  error?: string | string[] | null
  /** Appelé pendant l'envoi : le formulaire peut bloquer l'enregistrement. */
  onBusyChange?: (busy: boolean) => void
}

/**
 * Photo de profil facultative. Le fichier est préparé dans le navigateur (EXIF retiré,
 * 1024 px max) puis envoyé dans le dossier de l'utilisateur ; le formulaire n'envoie que
 * le chemin (`avatar_path`), dont le contenu est revérifié côté serveur.
 * Une photo envoyée puis remplacée avant l'enregistrement est supprimée aussitôt.
 */
export function AvatarField({ initialPath, name, seed, error, onBusyChange }: AvatarFieldProps) {
  const [path, setPath] = useState(initialPath ?? '')
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const serverError = (Array.isArray(error) ? error[0] : error) || null
  const shownError = localError ?? serverError

  // Supprime une photo envoyée mais pas encore enregistrée (jamais la photo enregistrée).
  const discardUnsaved = (candidate: string) => {
    if (!candidate || candidate === initialPath) return
    void createClient()
      .storage.from('avatars')
      .remove([candidate])
      .catch(() => undefined)
  }

  const setBusyState = (value: boolean) => {
    setBusy(value)
    onBusyChange?.(value)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setLocalError(null)
    setBusyState(true)
    try {
      const uploaded = await uploadMedia('avatars', file)
      discardUnsaved(path)
      setPath(uploaded.path)
    } catch (uploadError) {
      setLocalError(uploadError instanceof Error ? uploadError.message : 'L’envoi de la photo a échoué. Réessaie.')
    } finally {
      setBusyState(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const remove = () => {
    discardUnsaved(path)
    setPath('')
    setLocalError(null)
  }

  return (
    <fieldset className="flex items-center gap-4" aria-describedby={shownError ? errorId : undefined}>
      <legend className="sr-only">Photo de profil (facultative)</legend>
      <input type="hidden" name="avatar_path" value={path} />
      <div className="relative shrink-0">
        <Avatar src={avatarUrl(path || null)} name={name || 'Toi'} seed={seed} size="2xl" decorative />
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-overlay">
            <Spinner size="md" className="text-white" label="Envoi de la photo…" />
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p className="text-sm font-semibold text-ink">
          Photo de profil <span className="font-normal text-muted">(facultative)</span>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={Camera} disabled={busy} onClick={() => inputRef.current?.click()}>
            {path ? 'Changer la photo' : 'Choisir une photo'}
          </Button>
          {path ? (
            <Button variant="ghost" size="sm" icon={Trash2} disabled={busy} onClick={remove}>
              Retirer
            </Button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
        <p id={errorId} aria-live="polite" className="text-sm">
          {shownError ? (
            <span className="flex items-start gap-1.5 font-medium text-danger">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {shownError}
            </span>
          ) : (
            <span className="text-muted">JPEG, PNG ou WebP. Elle apparaît sur ton profil et à côté de tes posts.</span>
          )}
        </p>
      </div>
    </fieldset>
  )
}
