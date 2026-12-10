'use client'

import { useId, useState, useTransition, type FormEvent } from 'react'
import { CheckCircle2, Link2, Search } from 'lucide-react'
import { Button, ConfirmDialog, Field, Input } from '@/components/ui'
import { executeRemovalOrder, previewRemovalTarget, type RemovalCandidate, type RemovalOrderOutcome } from '@/lib/actions/admin'
import { formatDateTimeFr } from '@/lib/moderation/dates'
import { TARGET_LABELS } from '@/lib/moderation/labels'
import { SensitiveContent } from './sensitive-content'

/*
 * Injonction de retrait (règlement (UE) 2021/784) : coller l'adresse + la référence, vérifier
 * le contenu, retirer. Retrait immédiat ; preuve enregistrée (public.moderation_evidence, 6 mois)
 * et fichiers copiés dans le bucket privé moderation-evidence avant suppression.
 */
export function RemovalOrderForm() {
  const radioName = useId()
  const [url, setUrl] = useState('')
  const [authority, setAuthority] = useState('')
  const [reference, setReference] = useState('')
  const [candidates, setCandidates] = useState<RemovalCandidate[] | null>(null)
  const [selected, setSelected] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({})
  const [confirming, setConfirming] = useState(false)
  const [done, setDone] = useState<RemovalOrderOutcome | null>(null)
  const [pending, startTransition] = useTransition()

  function onCheck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    setDone(null)
    startTransition(async () => {
      const result = await previewRemovalTarget({ url })
      if (!result.ok) {
        setCandidates(null)
        setError(result.error)
        setFieldErrors(result.fieldErrors ?? {})
        return
      }
      setCandidates(result.data.candidates)
      const first = result.data.candidates[0]
      setSelected(first ? `${first.type}:${first.id}` : '')
    })
  }

  function openConfirm() {
    const missing: Record<string, string[]> = {}
    if (!authority.trim()) missing.authority = ['Indique l’autorité émettrice.']
    if (!reference.trim()) missing.orderReference = ['Indique la référence de l’injonction.']
    if (!selected) missing.target = ['Choisis le contenu visé.']
    setFieldErrors(missing)
    if (Object.keys(missing).length > 0) {
      setError(Object.values(missing)[0]?.[0] ?? null)
      return
    }
    setError(null)
    setConfirming(true)
  }

  async function execute(): Promise<boolean> {
    const [targetType, targetId] = selected.split(':')
    const candidate = candidates?.find((item) => item.type === targetType && item.id === targetId)
    if (!candidate) return false
    const result = await executeRemovalOrder({
      url,
      targetType: candidate.type,
      targetId: candidate.id,
      authority,
      orderReference: reference,
    })
    if (!result.ok) {
      setError(result.error)
      setFieldErrors(result.fieldErrors ?? {})
      return false
    }
    setDone(result.data)
    setCandidates(null)
    return true
  }

  if (done) {
    const files = done.files
    return (
      <div role="status" className="flex flex-col gap-3 rounded-card border-2 border-success bg-success-soft p-4 text-[0.9375rem] text-ink">
        <p className="flex items-center gap-2 font-bold">
          <CheckCircle2 aria-hidden="true" className="size-5 text-success" />
          Contenu retiré {done.removedAt ? `le ${formatDateTimeFr(done.removedAt)}` : ''}.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Informe sans tarder l’autorité émettrice du retrait et de son heure exacte (ci-dessus).</li>
          <li>
            {files.evidenceRecorded === false
              ? 'Attention : la preuve n’a pas pu être enregistrée (table moderation_evidence) : signale-le à l’éditeur.'
              : 'Preuves conservées 6 mois (art. 6 du règlement), prolongeables : gèle la décision dans l’historique si l’autorité le demande.'}
          </li>
          {files.total === 0 ? (
            <li>Aucun fichier rattaché.</li>
          ) : files.originalsKept ? (
            <li className="font-semibold text-danger">
              Copie des fichiers dans les preuves impossible : les originaux sont conservés (plus visibles sur le site). À
              traiter à la main dans Supabase Storage.
            </li>
          ) : (
            <li>
              {files.total} fichier(s) copié(s) dans les preuves puis supprimé(s){files.failed > 0 ? ` (${files.failed} suppression(s) à vérifier)` : ''}.
            </li>
          )}
          <li>La personne concernée a reçu l’exposé des motifs (voir les limites dans la documentation).</li>
        </ul>
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            setDone(null)
            setUrl('')
            setReference('')
          }}
        >
          Nouvelle injonction
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={onCheck} noValidate className="flex flex-col gap-4">
        <Field label="Adresse du contenu visé" hint="Telle qu’elle figure dans l’injonction (adresse d’Entre-Deux)." error={fieldErrors.url} required>
          <Input
            icon={Link2}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={2048}
            required
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Autorité émettrice" hint="Ex. OCLCTIC (PHAROS)" error={fieldErrors.authority} required>
            <Input value={authority} onChange={(event) => setAuthority(event.target.value)} maxLength={120} />
          </Field>
          <Field label="Référence de l’injonction" error={fieldErrors.orderReference} required>
            <Input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={120} />
          </Field>
        </div>
        <Button type="submit" variant="secondary" icon={Search} loading={pending && !confirming} loadingText="Recherche…" className="self-start">
          Trouver le contenu
        </Button>
      </form>

      {candidates ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-bold text-ink">Contenu à retirer</legend>
          {candidates.map((candidate) => {
            const key = `${candidate.type}:${candidate.id}`
            const date = formatDateTimeFr(candidate.createdAt)
            return (
              <div key={key} className="rounded-field border border-line p-3 has-[:checked]:border-danger has-[:checked]:bg-danger-soft">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="radio"
                    name={radioName}
                    value={key}
                    checked={selected === key}
                    onChange={() => setSelected(key)}
                    className="mt-1 size-4 shrink-0"
                  />
                  <span className="font-semibold text-ink">
                    {TARGET_LABELS[candidate.type]}
                    {candidate.username ? ` de @${candidate.username}` : ''}
                    {date ? ` · ${date}` : ''}
                    {candidate.hasMedia ? ' · avec fichier(s)' : ''}
                  </span>
                </label>
                {candidate.excerpt ? (
                  <div className="mt-2 pl-7">
                    <SensitiveContent label="Extrait" grave>
                      <p className="break-words text-sm text-ink">{candidate.excerpt}</p>
                    </SensitiveContent>
                  </div>
                ) : null}
              </div>
            )
          })}
        </fieldset>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-field bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}

      {candidates ? (
        <Button variant="danger" className="self-start" onClick={openConfirm}>
          Retirer maintenant
        </Button>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Retirer ce contenu sur injonction ?"
        description="Retrait immédiat pour tout le monde, fichiers copiés dans les preuves (conservées 6 mois) puis supprimés. Impossible de revenir en arrière."
        confirmLabel="Retirer"
        onConfirm={execute}
      />
    </div>
  )
}
