import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'
import { Briefcase, CalendarDays, MapPin, PenLine, Settings } from 'lucide-react'
import { PostList } from '@/components/post/post-list'
import { HelpTopicsSection } from '@/components/profile/help-topics'
import { ProfileActions } from '@/components/profile/profile-actions'
import { COMPOSE_HREF, Page } from '@/components/shell'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton, SkeletonPost } from '@/components/ui/skeleton'
import { requireProfile } from '@/lib/auth'
import { getPosts } from '@/lib/posts/queries'
import { getFriendshipDetails, getProfileByUsername } from '@/lib/profiles/queries'
import { PROFILE_STATUS_LABELS, type ProfileView } from '@/lib/profiles/types'

type Params = Promise<{ username: string }>

/** « @Lina », « %40lina » → « lina » (le pseudo est vérifié ensuite). */
function handleFrom(raw: string): string {
  let value = raw
  try {
    value = decodeURIComponent(raw)
  } catch {
    // Encodage invalide : la vérification du pseudo échouera.
  }
  return value.replace(/^@/, '').toLowerCase()
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username } = await params
  const profile = await getProfileByUsername(handleFrom(username))
  return {
    title: profile ? `${profile.display_name} (@${profile.username})` : 'Profil introuvable',
    robots: { index: false, follow: false },
  }
}

/*
 * Profil d'un membre (propriétaire : agent COMPTES). Introuvable (404) s'il n'existe pas,
 * n'a pas fini son inscription ou s'il y a un blocage entre vous : on ne distingue pas.
 */
export default function ProfilePage({ params }: { params: Params }) {
  return (
    <Page>
      <Suspense fallback={<ProfileFallback />}>
        <ProfileContent params={params} />
      </Suspense>
    </Page>
  )
}

const joinedFormat = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })

async function ProfileContent({ params }: { params: Params }) {
  const { user } = await requireProfile()
  const { username } = await params
  const profile = await getProfileByUsername(handleFrom(username))
  if (!profile) notFound()

  const relation = profile.is_me ? null : await getFriendshipDetails(profile.id)
  if (relation?.state === 'blocked' || relation?.state === 'self') notFound()

  const page = await getPosts({ authorId: profile.id })
  const firstName = profile.display_name.split(/\s+/)[0] || profile.display_name

  return (
    <>
      <ProfileHeader profile={profile}>
        {profile.is_me ? (
          <Button href="/parametres" variant="secondary" icon={Settings}>
            Modifier mon profil
          </Button>
        ) : relation ? (
          <ProfileActions
            profile={{ id: profile.id, username: profile.username, display_name: profile.display_name }}
            state={relation.state as Exclude<typeof relation.state, 'self' | 'blocked'>}
            friendshipId={relation.friendshipId}
          />
        ) : null}
      </ProfileHeader>

      <section aria-labelledby="titre-posts-profil" className="mt-8 pb-10">
        <h2 id="titre-posts-profil" className="mb-3 text-lg font-bold text-ink">
          Posts
        </h2>
        <PostList
          initial={page.posts}
          nextCursor={page.nextCursor}
          viewerId={user.id}
          source={{ authorId: profile.id }}
          label={profile.is_me ? 'Mes posts' : `Posts de ${profile.display_name}`}
          empty={
            profile.is_me ? (
              <EmptyState
                icon={PenLine}
                tone="sun"
                title="Tu n’as encore rien posté"
                description="Une question, une astuce, une victoire : ton premier post peut aider quelqu’un."
                action={
                  <Button href={COMPOSE_HREF} icon={PenLine}>
                    Poster
                  </Button>
                }
                as="h3"
              />
            ) : (
              <EmptyState
                icon={PenLine}
                tone="sky"
                title={`${firstName} n’a encore rien posté`}
                description="Ses posts visibles par toi s’afficheront ici."
                as="h3"
              />
            )
          }
        />
      </section>
    </>
  )
}

function ProfileHeader({ profile, children }: { profile: ProfileView; children: ReactNode }) {
  return (
    <section aria-labelledby="titre-profil" className="pt-4 md:pt-6">
      <div className="flex items-center gap-4">
        <Avatar src={profile.avatar_url} name={profile.display_name} seed={profile.id} size="2xl" className="shrink-0" />
        <div className="min-w-0">
          <h1 id="titre-profil" className="break-words text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-ink">
            {profile.display_name}
          </h1>
          <p className="mt-0.5 truncate text-muted">@{profile.username}</p>
          <Badge className="mt-2">{PROFILE_STATUS_LABELS[profile.status]}</Badge>
        </div>
      </div>

      {profile.bio ? <p className="mt-4 whitespace-pre-line break-words text-ink">{profile.bio}</p> : null}

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted">
        {profile.job_search ? (
          <li className="flex items-center gap-1.5">
            <Briefcase aria-hidden="true" className="size-4 shrink-0" />
            <span>
              <span className="sr-only">Cherche dans : </span>
              {profile.job_search}
            </span>
          </li>
        ) : null}
        {profile.city ? (
          <li className="flex items-center gap-1.5">
            <MapPin aria-hidden="true" className="size-4 shrink-0" />
            <span>
              <span className="sr-only">Ville : </span>
              {profile.city}
            </span>
          </li>
        ) : null}
        <li className="flex items-center gap-1.5">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
          <span>Membre depuis {joinedFormat.format(new Date(profile.joined_at))}</span>
        </li>
      </ul>

      <HelpTopicsSection topics={profile.help_topics} isMe={profile.is_me} />

      <div className="mt-5">{children}</div>
    </section>
  )
}

function ProfileFallback() {
  return (
    <div aria-busy="true" className="pt-4 md:pt-6">
      <p className="sr-only" role="status">
        Chargement du profil…
      </p>
      <div className="flex items-center gap-4">
        <Skeleton className="size-24 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-6 w-32 rounded-full" />
        </div>
      </div>
      <Skeleton className="mt-5 h-4 w-full max-w-md" />
      <Skeleton className="mt-2 h-4 w-2/3 max-w-sm" />
      <Skeleton className="mt-5 h-11 w-40 rounded-full" />
      <div className="mt-8 flex flex-col gap-4">
        <SkeletonPost />
        <SkeletonPost />
      </div>
    </div>
  )
}
