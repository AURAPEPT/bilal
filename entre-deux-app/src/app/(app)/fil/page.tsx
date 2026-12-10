import { Suspense } from 'react'
import type { Metadata } from 'next'
import { Coffee, PenLine, UserPlus, Users } from 'lucide-react'
import { Button, CATEGORY_ICONS, CATEGORY_LABELS, Chip, EmptyState, TabsNav, formatShortDate } from '@/components/ui'
import { Page, PageHeader } from '@/components/shell'
import { FeedComposer } from '@/components/feed/feed-composer'
import { FeedRail } from '@/components/feed/feed-rail'
import { FeedSkeleton } from '@/components/feed/feed-skeleton'
import { PostList } from '@/components/post/post-list'
import { requireProfile } from '@/lib/auth'
import { Constants } from '@/lib/database.types'
import { getPosts } from '@/lib/posts/queries'
import { isPermanentSuspension } from '@/lib/moderation/dates'
import { activeSuspension } from '@/lib/posts/suspension'
import type { PostCategory, PostSource } from '@/lib/posts/types'

export const metadata: Metadata = { title: 'Fil' }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

type FeedTab = 'pour-toi' | 'amis'

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function parseCategory(value: string | undefined): PostCategory | undefined {
  return (Constants.public.Enums.post_category as readonly string[]).includes(value ?? '')
    ? (value as PostCategory)
    : undefined
}

/** Adresse du fil (paramètres en français, partageables). */
function filHref(tab: FeedTab, category?: PostCategory): string {
  const params = new URLSearchParams()
  if (tab === 'amis') params.set('onglet', 'amis')
  if (category) params.set('categorie', category)
  const query = params.toString()
  return query ? `/fil?${query}` : '/fil'
}

export default function FilPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page rail={<FeedRail />}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Fil" description="Les astuces, questions et bons moments de la communauté" />
            <FeedSkeleton />
          </>
        }
      >
        <Feed searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}

async function Feed({ searchParams }: { searchParams: SearchParams }) {
  const { user, profile } = await requireProfile()
  const params = await searchParams
  const tab: FeedTab = first(params.onglet) === 'amis' ? 'amis' : 'pour-toi'
  const category = parseCategory(first(params.categorie))
  const compose = first(params.compose) === '1'

  const source: PostSource = { onlyFriends: tab === 'amis', ...(category ? { category } : {}) }
  const { posts, nextCursor } = await getPosts(source)

  const suspendedUntil = activeSuspension(profile.suspended_until)

  return (
    <>
      <PageHeader
        title="Fil"
        description="Les astuces, questions et bons moments de la communauté"
        tabs={
          <TabsNav
            label="Choix du fil"
            activeHref={filHref(tab)}
            items={[
              { href: filHref('pour-toi'), label: 'Pour toi', exact: true },
              { href: filHref('amis'), label: 'Amis', exact: true },
            ]}
          />
        }
      />

      <div className="flex flex-col gap-4">
        {suspendedUntil ? (
          <p className="rounded-card border border-line bg-warning-soft px-4 py-3 text-sm font-semibold text-warning" role="status">
            {isPermanentSuspension(suspendedUntil)
              ? 'Ton compte est suspendu définitivement : tu ne peux plus publier.'
              : `Ton compte est suspendu jusqu’au ${formatShortDate(suspendedUntil)} : tu ne peux pas publier pour l’instant.`}{' '}
            Tu peux
            toujours lire la décision dans l’espace Modération et télécharger tes données.
          </p>
        ) : (
          <FeedComposer autoFocus={compose} afterPostHref={filHref(tab, category)} />
        )}

        <nav aria-label="Filtrer par catégorie" className="-mx-4 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
          <ul className="flex gap-2 pb-1">
            <li>
              <Chip href={filHref(tab)} selected={!category} scroll={false}>
                Tout
              </Chip>
            </li>
            {Constants.public.Enums.post_category.map((value) => (
              <li key={value}>
                <Chip
                  href={filHref(tab, value)}
                  selected={category === value}
                  tone={value}
                  icon={CATEGORY_ICONS[value]}
                  scroll={false}
                >
                  {CATEGORY_LABELS[value]}
                </Chip>
              </li>
            ))}
          </ul>
        </nav>

        <PostList
          initial={posts}
          nextCursor={nextCursor}
          viewerId={user.id}
          source={source}
          label={tab === 'amis' ? 'Posts de tes amis' : 'Posts du fil'}
          empty={<FeedEmpty tab={tab} category={category} />}
        />
      </div>
    </>
  )
}

function FeedEmpty({ tab, category }: { tab: FeedTab; category?: PostCategory }) {
  if (category) {
    return (
      <EmptyState
        icon={PenLine}
        tone="sun"
        title={`Rien dans « ${CATEGORY_LABELS[category]} » pour l’instant`}
        description="Lance le sujet : ton post peut aider quelqu’un."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button href={`${filHref(tab, category)}&compose=1`} icon={PenLine}>
              Poster
            </Button>
            <Button variant="ghost" href={filHref(tab)}>
              Voir tout le fil
            </Button>
          </div>
        }
      />
    )
  }
  if (tab === 'amis') {
    return (
      <EmptyState
        icon={Users}
        tone="lilac"
        title="Pas encore de post de tes amis"
        description="Ajoute des amis pour voir ici ce qu’ils partagent : on avance mieux à plusieurs."
        action={
          <Button href="/amis" icon={UserPlus}>
            Trouver des gens
          </Button>
        }
      />
    )
  }
  return (
    <EmptyState
      icon={Coffee}
      tone="sky"
      title="Ton fil est encore calme"
      description="Ajoute des amis ou rejoins un groupe : leurs astuces et bons plans arriveront ici."
      action={
        <Button href="/amis" icon={UserPlus}>
          Trouver des gens
        </Button>
      }
    />
  )
}
