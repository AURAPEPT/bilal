import { Suspense } from 'react'
import type { Metadata } from 'next'
import { CheckCircle2 } from 'lucide-react'
import { Button, Skeleton } from '@/components/ui'
import { parseShortReference } from '@/lib/moderation/labels'
import { EmergencyHelp } from '../emergency-help'

export const metadata: Metadata = {
  title: 'Signalement envoyé',
  robots: { index: false },
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default function NoticeSentPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="flex items-center gap-3">
        <CheckCircle2 aria-hidden="true" className="size-8 shrink-0 text-success" />
        <h1 className="text-title font-extrabold text-ink">Signalement envoyé</h1>
      </div>
      <Suspense fallback={<Skeleton className="mt-4 h-24 w-full" />}>
        <Receipt searchParams={searchParams} />
      </Suspense>

      <section aria-labelledby="suite-titre" className="mt-8 max-w-prose">
        <h2 id="suite-titre" className="text-lg font-bold text-ink">
          Et maintenant ?
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[0.9375rem] leading-relaxed text-ink">
          <li>Une personne de l’équipe de modération examine ton signalement, sans outil automatisé. Les cas les plus graves passent en premier.</li>
          <li>Elle décide : retrait du contenu, autre mesure envers son auteur, ou aucune mesure si le contenu n’est ni illicite ni contraire à nos règles.</li>
          <li>Si tu as laissé ton e-mail, tu reçois la décision et les recours possibles.</li>
        </ol>
      </section>

      <EmergencyHelp className="mt-8" />

      <div className="mt-8 flex flex-wrap gap-2">
        <Button href="/signaler" variant="secondary">
          Signaler un autre contenu
        </Button>
        <Button href="/" variant="ghost">
          Retour à l’accueil
        </Button>
      </div>
    </div>
  )
}

async function Receipt({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const ref = parseShortReference(Array.isArray(params.ref) ? params.ref[0] : params.ref)
  const ack = Array.isArray(params.accuse) ? params.accuse[0] : params.accuse

  return (
    <div className="mt-4 max-w-prose space-y-3 text-[0.9375rem] leading-relaxed text-ink">
      <p>Merci. Ton signalement est bien enregistré.</p>
      {ref ? (
        <p className="rounded-card bg-surface-2 px-4 py-3">
          Ta référence : <strong className="font-display text-lg tabular-nums tracking-wide">{ref}</strong>
          <span className="block text-sm text-muted">Note-la : elle te servira si tu nous écris à propos de ce signalement.</span>
        </p>
      ) : null}
      {ack === 'envoye' ? (
        <p role="status">Un accusé de réception vient de partir vers ton adresse e-mail (pense à regarder dans les indésirables).</p>
      ) : ack === 'differe' ? (
        <p role="status">
          L’accusé de réception n’a pas pu partir tout de suite : il te sera envoyé dès que possible. Ton signalement, lui,
          est bien enregistré.
        </p>
      ) : (
        <p role="status">
          Tu n’as pas indiqué d’e-mail : tu ne recevras ni accusé de réception ni décision, mais ton signalement sera traité.
        </p>
      )}
    </div>
  )
}
