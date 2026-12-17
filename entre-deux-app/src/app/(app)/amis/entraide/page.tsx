import type { Metadata } from 'next'
import Form from 'next/form'
import { Suspense } from 'react'
import { HandHeart, MapPin, PenLine, SearchX } from 'lucide-react'
import { MemberRow } from '@/components/friends/member-row'
import { HELPERS_HREF } from '@/components/profile/help-topics'
import { COMPOSE_HREF, Page, PageHeader } from '@/components/shell'
import { Chip } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { requireProfile } from '@/lib/auth'
import { normalizeSearchQuery, searchHelpers } from '@/lib/profiles/queries'
import { HELP_TOPICS, HELP_TOPIC_LABELS, formatHelpTopics, isHelpTopic, type HelpTopic } from '@/lib/profiles/types'

export const metadata: Metadata = { title: 'Qui peut m’aider ?' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const TITLE = 'Qui peut m’aider ?'
const DESCRIPTION = 'Des membres proposent un coup de pouce. Choisis un sujet, et ta ville si tu veux.'

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function hrefFor(topic: HelpTopic, city: string): string {
  const params = new URLSearchParams({ sujet: topic })
  if (city) params.set('ville', city)
  return `${HELPERS_HREF}?${params.toString()}`
}

/*
 * « Qui peut m’aider ? » (migration 9, « Coups de pouce ») : membres qui peuvent aider sur un
 * sujet (`?sujet=`), éventuellement dans une ville (`?ville=`). Sous /amis : réservé aux
 * membres connectés (proxy). Membres bloqués masqués par la RLS.
 */
export default function EntraidePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page>
      <Suspense fallback={<EntraideFallback />}>
        <EntraideContent searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}

async function EntraideContent({ searchParams }: { searchParams: SearchParams }) {
  await requireProfile()
  const params = await searchParams
  const rawTopic = first(params.sujet)
  const topic = isHelpTopic(rawTopic) ? rawTopic : null
  const city = normalizeSearchQuery(first(params.ville))
  const results = topic ? await searchHelpers(topic, city) : null

  return (
    <>
      <PageHeader title={TITLE} description={DESCRIPTION} backHref="/amis?onglet=trouver" backLabel="Retour à Amis" />
      <div className="flex flex-col gap-5 pb-10">
        <nav aria-label="Sujets">
          <ul className="flex flex-wrap gap-2">
            {HELP_TOPICS.map((value) => (
              <li key={value}>
                <Chip href={hrefFor(value, city)} selected={value === topic} tone="accent" scroll={false}>
                  {HELP_TOPIC_LABELS[value]}
                </Chip>
              </li>
            ))}
          </ul>
        </nav>

        {topic ? (
          <Form action={HELPERS_HREF} role="search" className="flex gap-2">
            <input type="hidden" name="sujet" value={topic} />
            <label htmlFor="entraide-ville" className="sr-only">
              Ville (facultatif)
            </label>
            <Input
              id="entraide-ville"
              name="ville"
              type="search"
              defaultValue={city}
              placeholder="Ville (facultatif), ex. Lyon"
              icon={MapPin}
              pill
              maxLength={50}
              autoComplete="address-level2"
              enterKeyHint="search"
              containerClassName="flex-1"
            />
            <Button type="submit" variant="secondary">
              Filtrer
            </Button>
          </Form>
        ) : null}

        <div aria-live="polite">
          {topic === null || results === null ? (
            <EmptyState
              icon={HandHeart}
              tone="mint"
              title="Choisis un sujet"
              description="CV, entretien, démarches… Tu verras qui peut te filer un coup de main."
              className="py-8"
            />
          ) : results.length === 0 ? (
            <EmptyState
              icon={SearchX}
              tone="lilac"
              title={city ? `Personne pour l’instant à « ${city} »` : 'Personne pour l’instant sur ce sujet'}
              description="Pose ta question dans le fil : quelqu’un saura sûrement t’aider."
              action={
                <Button href={COMPOSE_HREF} icon={PenLine}>
                  Poser ma question
                </Button>
              }
              className="py-8"
            />
          ) : (
            <section aria-labelledby="titre-entraide-resultats">
              <h2 id="titre-entraide-resultats" className="text-sm font-semibold text-muted">
                {results.length} {results.length > 1 ? 'personnes peuvent' : 'personne peut'} t’aider pour «{' '}
                {HELP_TOPIC_LABELS[topic]} »{city ? ` à « ${city} »` : ''}
              </h2>
              <ul className="divide-y divide-line" data-testid="helpers-results">
                {results.map((helper) => (
                  <MemberRow key={helper.id} profile={helper} meta={`Peut aider pour : ${formatHelpTopics(helper.help_topics)}`} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  )
}

function EntraideFallback() {
  return (
    <div aria-busy="true">
      <PageHeader title={TITLE} description={DESCRIPTION} />
      <p className="sr-only" role="status">
        Chargement…
      </p>
      <div className="flex flex-wrap gap-2">
        {[0, 1, 2, 3, 4].map((index) => (
          <Skeleton key={index} className="h-10 w-28 rounded-full" />
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-4">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="size-12 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
