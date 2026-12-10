import { Suspense } from 'react'
import type { Metadata } from 'next'
import Form from 'next/form'
import { Compass, Plus, Search, UsersRound } from 'lucide-react'
import { CommunityCard } from '@/components/communities/community-card'
import { GroupsSkeleton } from '@/components/communities/community-skeletons'
import { Page, PageHeader } from '@/components/shell'
import { Button, EmptyState, Input } from '@/components/ui'
import { requireProfile } from '@/lib/auth'
import { discoverCommunities, listMyCommunities } from '@/lib/communities/queries'

export const metadata: Metadata = { title: 'Groupes' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

export default function GroupesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page width="wide">
      <PageHeader
        title="Groupes"
        description="Retrouve des gens qui cherchent la même chose que toi."
        actions={
          <Button href="/groupes/nouveau" icon={Plus} size="sm">
            Créer un groupe
          </Button>
        }
      />
      <Suspense fallback={<GroupsSkeleton />}>
        <Groups searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}

async function Groups({ searchParams }: { searchParams: SearchParams }) {
  await requireProfile()
  const query = first((await searchParams).q).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 60)
  const [mine, found] = await Promise.all([listMyCommunities(), discoverCommunities({ query })])
  // Sans recherche, « Découvrir » ne repropose pas les groupes dont on fait déjà partie.
  const discover = query ? found : found.filter((c) => c.my_status === null)

  return (
    <div className="flex flex-col gap-10 pt-2">
      <section aria-labelledby="titre-mes-groupes" className="flex flex-col gap-4">
        <h2 id="titre-mes-groupes" className="text-xl font-extrabold text-ink">
          Mes groupes
        </h2>
        {mine.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            tone="lilac"
            size="sm"
            title="Tu n’as rejoint aucun groupe"
            description="Les groupes réunissent des gens qui cherchent la même chose que toi."
            action={
              <Button href="#decouvrir" variant="secondary">
                Explorer les groupes
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {mine.map((community) => (
              <li key={community.id}>
                <CommunityCard community={community} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="decouvrir" aria-labelledby="titre-decouvrir" className="flex scroll-mt-24 flex-col gap-4">
        <h2 id="titre-decouvrir" className="text-xl font-extrabold text-ink">
          Découvrir
        </h2>
        <Form action="/groupes" role="search" aria-label="Chercher un groupe" className="flex gap-2">
          <label htmlFor="recherche-groupes" className="sr-only">
            Nom du groupe
          </label>
          <Input
            id="recherche-groupes"
            name="q"
            type="search"
            icon={Search}
            pill
            defaultValue={query}
            placeholder="Alternance, BTP, Lyon…"
            maxLength={60}
            autoComplete="off"
            containerClassName="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary">
            Chercher
          </Button>
        </Form>
        {discover.length === 0 ? (
          query ? (
            <EmptyState
              icon={Search}
              size="sm"
              title={`Aucun résultat pour « ${query} »`}
              description="Vérifie l’orthographe ou essaie un mot plus large."
              action={
                <Button href="/groupes#decouvrir" variant="ghost">
                  Effacer la recherche
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Compass}
              tone="sky"
              size="sm"
              title="Rien de nouveau à découvrir"
              description="Lance un groupe sur ce qui t’occupe en ce moment : ça prend une minute."
              action={
                <Button href="/groupes/nouveau" variant="secondary" icon={Plus}>
                  Créer un groupe
                </Button>
              }
            />
          )
        ) : (
          <>
            {query ? (
              <p role="status" className="text-sm text-muted">
                {discover.length} groupe{discover.length > 1 ? 's' : ''} public{discover.length > 1 ? 's' : ''} pour « {query} »
              </p>
            ) : null}
            <ul className="grid gap-3 sm:grid-cols-2">
              {discover.map((community) => (
                <li key={community.id}>
                  <CommunityCard community={community} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  )
}
