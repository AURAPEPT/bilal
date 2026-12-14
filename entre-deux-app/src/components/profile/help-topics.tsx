import { HandHeart } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { HELP_TOPIC_LABELS, sortHelpTopics } from '@/lib/profiles/types'

/** Adresse de la recherche « Qui peut m’aider ? » (sous /amis : réservée aux membres connectés). */
export const HELPERS_HREF = '/amis/entraide'

/**
 * « Coups de pouce » sur un profil : « Je peux aider pour : CV, Entretien ». Rien si le membre
 * n’a rien choisi ; sur son propre profil vide, une invitation douce à le remplir.
 */
export function HelpTopicsSection({ topics, isMe }: { topics: readonly string[]; isMe: boolean }) {
  const list = sortHelpTopics(topics)
  if (list.length === 0) {
    if (!isMe) return null
    return (
      <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-surface-2 p-4 sm:flex-row sm:items-center" data-testid="help-topics-invite">
        <HandHeart aria-hidden="true" className="size-6 shrink-0 text-accent-text" />
        <p className="flex-1 text-[0.9375rem] text-ink">
          Toi aussi, tu peux filer un coup de pouce. Dis en quoi tu peux aider (CV, entretien…) : d’autres membres
          pourront te trouver.
        </p>
        <Button href="/parametres#coups-de-pouce" variant="soft" size="sm" className="self-start sm:self-auto">
          Choisir mes sujets
        </Button>
      </div>
    )
  }
  return (
    <section aria-labelledby="titre-coups-de-pouce" className="mt-4" data-testid="help-topics">
      <h2 id="titre-coups-de-pouce" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
        <HandHeart aria-hidden="true" className="size-4 text-accent-text" />
        Je peux aider pour :
      </h2>
      <ul className="flex flex-wrap gap-2">
        {list.map((topic) => (
          <li key={topic}>
            <Badge tone="accent">{HELP_TOPIC_LABELS[topic]}</Badge>
          </li>
        ))}
      </ul>
    </section>
  )
}
