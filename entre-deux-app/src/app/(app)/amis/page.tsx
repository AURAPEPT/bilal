import type { Metadata } from 'next'
import Form from 'next/form'
import Link from 'next/link'
import { Suspense } from 'react'
import { HandHeart, Inbox, Search, Send, UserSearch, Users } from 'lucide-react'
import { Page, PageHeader } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { RelativeTime } from '@/components/ui/relative-time'
import { Skeleton } from '@/components/ui/skeleton'
import { TabsNav } from '@/components/ui/tabs'
import {
  FriendActions,
  ReceivedRequestActions,
  SearchResultActions,
  SentRequestActions,
} from '@/components/friends/friend-actions'
import { MemberRow } from '@/components/friends/member-row'
import { HELPERS_HREF } from '@/components/profile/help-topics'
import { requireProfile } from '@/lib/auth'
import { listFriendRequests, listFriends, normalizeSearchQuery, searchMembers } from '@/lib/profiles/queries'

export const metadata: Metadata = { title: 'Amis' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>
type Tab = 'amis' | 'demandes' | 'envoyees' | 'trouver'

const TAB_HREF: Record<Tab, string> = {
  amis: '/amis',
  demandes: '/amis?onglet=demandes',
  envoyees: '/amis?onglet=envoyees',
  trouver: '/amis?onglet=trouver',
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function parseTab(value: string | undefined): Tab {
  return value === 'demandes' || value === 'envoyees' || value === 'trouver' ? value : 'amis'
}

/*
 * Amis (propriétaire : agent COMPTES) : onglets « Mes amis », « Demandes reçues »,
 * « Envoyées », « Trouver des gens » (`?onglet=`, recherche `?q=`).
 */
export default function AmisPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page>
      <Suspense fallback={<AmisFallback />}>
        <AmisContent searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}

async function AmisContent({ searchParams }: { searchParams: SearchParams }) {
  await requireProfile()
  const params = await searchParams
  const tab = parseTab(first(params.onglet))
  const query = normalizeSearchQuery(first(params.q))

  const [friends, requests, results] = await Promise.all([
    tab === 'amis' ? listFriends() : null,
    listFriendRequests(),
    tab === 'trouver' && query.length >= 2 ? searchMembers(query) : null,
  ])

  const tabs = (
    <TabsNav
      label="Sections des amis"
      activeHref={TAB_HREF[tab]}
      items={[
        { href: TAB_HREF.amis, label: 'Mes amis' },
        { href: TAB_HREF.demandes, label: 'Reçues', count: requests.received.length || undefined },
        { href: TAB_HREF.envoyees, label: 'Envoyées' },
        { href: TAB_HREF.trouver, label: 'Trouver' },
      ]}
    />
  )

  return (
    <>
      <PageHeader title="Amis" description="Les gens avec qui tu avances, et ceux qui veulent te rejoindre." tabs={tabs} />
      <div className="pb-10">
        {tab === 'amis' && friends ? <FriendsTab friends={friends} /> : null}
        {tab === 'demandes' ? <ReceivedTab requests={requests.received} /> : null}
        {tab === 'envoyees' ? <SentTab requests={requests.sent} /> : null}
        {tab === 'trouver' ? <FindTab query={query} results={results} /> : null}
      </div>
    </>
  )
}

function FindPeopleButton() {
  return (
    <Button href={TAB_HREF.trouver} icon={UserSearch}>
      Trouver des gens
    </Button>
  )
}

function FriendsTab({ friends }: { friends: Awaited<ReturnType<typeof listFriends>> }) {
  if (friends.length === 0) {
    return (
      <EmptyState
        icon={Users}
        tone="sun"
        title="Pas encore d’amis ici"
        description="Cherche des gens de ta ville ou de ton secteur : on avance mieux à plusieurs."
        action={<FindPeopleButton />}
        className="py-10"
      />
    )
  }
  return (
    <section aria-labelledby="titre-mes-amis">
      <h2 id="titre-mes-amis" className="pt-2 text-sm font-semibold text-muted">
        {friends.length} {friends.length > 1 ? 'ami·es' : 'ami·e'}
      </h2>
      <ul className="divide-y divide-line">
        {friends.map((friend) => (
          <MemberRow key={friend.id} profile={friend} actions={<FriendActions friend={friend} />} />
        ))}
      </ul>
    </section>
  )
}

type Requests = Awaited<ReturnType<typeof listFriendRequests>>

function ReceivedTab({ requests }: { requests: Requests['received'] }) {
  if (requests.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        tone="sky"
        title="Aucune demande en attente"
        description="Quand quelqu’un voudra t’ajouter, ça s’affichera ici."
        className="py-10"
      />
    )
  }
  return (
    <section aria-labelledby="titre-recues">
      <h2 id="titre-recues" className="pt-2 text-sm font-semibold text-muted">
        {requests.length} {requests.length > 1 ? 'demandes reçues' : 'demande reçue'}
      </h2>
      <ul className="divide-y divide-line">
        {requests.map((request) => (
          <MemberRow
            key={request.id}
            profile={request.profile}
            meta={
              <>
                Demande reçue <RelativeTime date={request.created_at} />
              </>
            }
            actions={<ReceivedRequestActions requestId={request.id} profile={request.profile} />}
          />
        ))}
      </ul>
    </section>
  )
}

function SentTab({ requests }: { requests: Requests['sent'] }) {
  if (requests.length === 0) {
    return (
      <EmptyState
        icon={Send}
        tone="mint"
        title="Aucune demande envoyée"
        description="Les demandes que tu envoies restent ici jusqu’à leur réponse."
        action={<FindPeopleButton />}
        className="py-10"
      />
    )
  }
  return (
    <section aria-labelledby="titre-envoyees">
      <h2 id="titre-envoyees" className="pt-2 text-sm font-semibold text-muted">
        {requests.length} {requests.length > 1 ? 'demandes en attente de réponse' : 'demande en attente de réponse'}
      </h2>
      <ul className="divide-y divide-line">
        {requests.map((request) => (
          <MemberRow
            key={request.id}
            profile={request.profile}
            meta={
              <>
                Envoyée <RelativeTime date={request.created_at} />
              </>
            }
            actions={<SentRequestActions profile={request.profile} />}
          />
        ))}
      </ul>
    </section>
  )
}

function FindTab({ query, results }: { query: string; results: Awaited<ReturnType<typeof searchMembers>> | null }) {
  return (
    <section aria-labelledby="titre-trouver" className="pt-2">
      <h2 id="titre-trouver" className="sr-only">
        Trouver des gens
      </h2>
      <Form action="/amis" role="search" className="flex gap-2">
        <input type="hidden" name="onglet" value="trouver" />
        <label htmlFor="recherche-membres" className="sr-only">
          Pseudo ou nom
        </label>
        <Input
          id="recherche-membres"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Pseudo ou nom, ex. lina"
          icon={Search}
          pill
          maxLength={50}
          autoComplete="off"
          enterKeyHint="search"
          containerClassName="flex-1"
        />
        <Button type="submit" variant="secondary">
          Chercher
        </Button>
      </Form>

      {/* « Coups de pouce » (COMMU, v1.1) : recherche par sujet d'aide. */}
      <Link
        href={HELPERS_HREF}
        className="mt-3 flex min-h-11 items-center gap-2 rounded-2xl bg-surface-2 px-4 py-2 text-[0.9375rem] font-semibold text-ink hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <HandHeart aria-hidden="true" className="size-5 shrink-0 text-accent-text" />
        Qui peut m’aider ? CV, entretien, démarches…
      </Link>

      <div aria-live="polite" className="mt-2">
        {results === null ? (
          <p className="py-6 text-center text-sm text-muted">
            {query.length === 1 ? 'Tape au moins 2 caractères.' : 'Cherche un pseudo ou un nom pour ajouter quelqu’un.'}
          </p>
        ) : results.length === 0 ? (
          <EmptyState
            icon={UserSearch}
            tone="lilac"
            title={`Aucun résultat pour « ${query} »`}
            description="Vérifie l’orthographe ou essaie un mot plus large."
            className="py-10"
          />
        ) : (
          <>
            <p className="sr-only">
              {results.length} {results.length > 1 ? 'résultats' : 'résultat'}
            </p>
            <ul className="divide-y divide-line">
              {results.map((result) => (
                <MemberRow key={result.id} profile={result} actions={<SearchResultActions result={result} />} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}

function AmisFallback() {
  return (
    <div aria-busy="true">
      <PageHeader title="Amis" description="Les gens avec qui tu avances, et ceux qui veulent te rejoindre." />
      <p className="sr-only" role="status">
        Chargement…
      </p>
      <div className="flex flex-col gap-4 pt-2">
        {[0, 1, 2, 3].map((index) => (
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
