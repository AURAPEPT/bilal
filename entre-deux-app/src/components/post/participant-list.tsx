import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { Card } from '@/components/ui/card'
import { PARTICIPANTS_LIST_MAX, participantCountLabel, type PostParticipant } from '@/lib/posts/types'

/**
 * Page d’une sortie : qui vient (avatar, nom, @pseudo, lien vers le profil), dans l’ordre
 * d’arrivée. La liste est filtrée par la RLS (membres bloqués masqués) : elle peut être plus
 * courte que le compteur, qui compte tout le monde.
 */
export function ParticipantList({
  participants,
  total,
  isMine,
}: {
  participants: PostParticipant[]
  total: number
  isMine: boolean
}) {
  const hidden = Math.max(0, total - participants.length)
  return (
    <Card as="section" aria-labelledby="titre-participants" padding="md" data-testid="participant-list">
      <h2 id="titre-participants" className="font-display text-lg font-bold">
        Qui vient ?
      </h2>
      <p className="mt-0.5 text-sm text-muted">{participantCountLabel(total)}</p>
      {participants.length === 0 ? (
        <p className="mt-3 text-[0.9375rem] text-muted">
          {isMine ? 'Partage ta sortie : les premiers qui disent « Je viens » s’afficheront ici.' : 'Lance-toi : dis « Je viens » !'}
        </p>
      ) : (
        <ul className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {participants.map((person) => (
            <li key={person.id}>
              <Link
                href={`/u/${person.username}`}
                className="flex min-h-12 min-w-0 items-center gap-3 rounded-2xl py-1.5 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Avatar src={person.avatar_url} name={person.display_name} seed={person.username} size="md" decorative />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink">{person.display_name}</span>
                  <span className="block truncate text-sm text-muted">@{person.username}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && participants.length >= PARTICIPANTS_LIST_MAX ? (
        <p className="mt-2 text-sm text-muted">Et {hidden} de plus.</p>
      ) : null}
    </Card>
  )
}
