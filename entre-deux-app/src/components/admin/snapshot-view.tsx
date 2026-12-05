import { MediaGrid, type MediaItem } from '@/components/ui'
import { formatDateTimeFr } from '@/lib/moderation/dates'
import { TARGET_LABELS } from '@/lib/moderation/labels'
import type { SnapshotView } from '@/lib/moderation/snapshot'
import { SensitiveContent } from './sensitive-content'

/*
 * Copie d'un contenu signalé (texte brut, jamais de HTML), floutée par défaut.
 * `media` : URL signées (clé « bucket:chemin »), produites après la garde is_moderator().
 */
export function SnapshotContent({
  view,
  media,
  grave = false,
}: {
  view: SnapshotView | null
  media: Record<string, string>
  grave?: boolean
}) {
  if (!view) {
    return <p className="text-sm text-muted">Copie du contenu indisponible.</p>
  }
  const items: MediaItem[] = view.media
    .map((ref) => {
      const url = media[`${ref.bucket}:${ref.path}`]
      return url ? { url, kind: ref.kind, alt: ref.kind === 'video' ? 'Vidéo du contenu signalé' : 'Photo du contenu signalé' } : null
    })
    .filter((item): item is MediaItem => item !== null)
  const missingMedia = view.media.length - items.length
  const date = formatDateTimeFr(view.createdAt)

  return (
    <SensitiveContent label={TARGET_LABELS[view.type]} grave={grave}>
      <div className="flex flex-col gap-2 rounded-card bg-surface-2 p-3 text-[0.9375rem] text-ink">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          {TARGET_LABELS[view.type]}
          {view.username ? ` · @${view.username}` : ''}
          {date ? ` · ${date}` : ''}
        </p>
        {view.title ? <p className="font-bold">{view.title}</p> : null}
        {view.body ? (
          <p className="whitespace-pre-wrap break-words">{view.body}</p>
        ) : view.media.length === 0 ? (
          <p className="italic text-muted">(sans texte)</p>
        ) : null}
        {view.facts.length > 0 ? (
          <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
            {view.facts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt className="font-semibold text-muted">{fact.label}</dt>
                <dd className="break-words">{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {items.length > 0 ? <MediaGrid items={items} label="Photo du contenu signalé" /> : null}
        {missingMedia > 0 ? (
          <p className="text-sm text-muted">
            {missingMedia === 1 ? '1 fichier n’est plus disponible.' : `${missingMedia} fichiers ne sont plus disponibles.`}
          </p>
        ) : null}
      </div>
    </SensitiveContent>
  )
}
