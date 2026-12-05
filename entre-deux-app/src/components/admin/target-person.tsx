import { Badge, UserChip } from '@/components/ui'
import { describeSuspensionEnd } from '@/lib/moderation/dates'
import type { TargetPerson } from '@/lib/moderation/queries'

/** Personne concernée par un contenu (jamais la personne qui a signalé). */
export function TargetPersonChip({ person, priorDecisions }: { person: TargetPerson | null; priorDecisions?: number }) {
  if (!person) return <p className="text-sm text-muted">Compte supprimé ou inconnu.</p>
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <UserChip
        user={{ username: person.username, displayName: person.displayName, avatarUrl: person.avatarUrl }}
        size="sm"
        href={`/u/${person.username}`}
      />
      {person.suspended ? (
        <Badge tone="danger" size="sm">
          Suspendu·e {describeSuspensionEnd(person.suspendedUntil)}
        </Badge>
      ) : null}
      {priorDecisions ? (
        <Badge tone="warning" size="sm">
          {priorDecisions === 1 ? '1 décision antérieure' : `${priorDecisions} décisions antérieures`}
        </Badge>
      ) : null}
    </div>
  )
}
