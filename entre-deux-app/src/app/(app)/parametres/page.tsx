import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense, type ReactNode } from 'react'
import { Download, ExternalLink, LogOut } from 'lucide-react'
import { Page, PageHeader } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ThemeSwitch } from '@/components/ui/theme'
import { BlockedList } from '@/components/settings/blocked-list'
import { DeleteAccount } from '@/components/settings/delete-account'
import { ProfileSettingsForm } from '@/components/settings/profile-settings-form'
import { requireProfile } from '@/lib/auth'
import { listBlockedMembers } from '@/lib/profiles/queries'

export const metadata: Metadata = { title: 'Paramètres' }

const LEGAL_LINKS = [
  { href: '/cgu', label: 'Conditions d’utilisation' },
  { href: '/confidentialite', label: 'Politique de confidentialité' },
  { href: '/cookies', label: 'Cookies' },
  { href: '/regles', label: 'Règles de la communauté' },
  { href: '/mentions-legales', label: 'Mentions légales' },
] as const

/*
 * Paramètres (propriétaire : agent COMPTES) : profil, apparence, membres bloqués, données
 * (export RGPD), déconnexion, suppression du compte, liens légaux.
 */
export default function ParametresPage() {
  return (
    <Page width="wide">
      <PageHeader title="Paramètres" description="Ton profil, ton affichage et ton compte." />
      {/* grid-cols-1 (minmax(0, 1fr)) : sans lui, la colonne implicite « auto » s'élargit au texte
          non coupé (pseudo + date d'un membre bloqué) et la page déborde en largeur sur mobile. */}
      <div className="grid grid-cols-1 items-start gap-5 pb-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <Suspense fallback={<ProfileFormFallback />}>
          <ProfileSection />
        </Suspense>

        <div className="flex flex-col gap-5">
          {/* La légende visible du sélecteur sert de titre à la carte. */}
          <Card as="section" aria-label="Apparence" padding="md">
            <ThemeSwitch showLegend legend="Apparence" />
            <p className="mt-2 text-sm text-muted">Auto suit le réglage de ton téléphone ou de ton ordinateur.</p>
          </Card>

          <Suspense fallback={<SectionFallback title="Membres bloqués" />}>
            <BlockedSection />
          </Suspense>

          <Section
            id="donnees"
            title="Mes données"
            description="Une copie de tout ce que tu as partagé sur Entre-Deux, dans un fichier JSON."
          >
            {/* Lien de téléchargement (route GET, réponse en pièce jointe) : pas de préchargement. */}
            <a
              href="/parametres/export"
              download
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface-2 px-5 font-semibold text-ink hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Download aria-hidden="true" className="size-5" />
              Télécharger mes données
            </a>
          </Section>

          <Suspense fallback={<SectionFallback title="Mon compte" />}>
            <AccountSection />
          </Suspense>

          <Section id="infos-legales" title="Infos légales">
            <ul className="flex flex-col">
              {LEGAL_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-1 text-ink hover:text-accent-text focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {link.label}
                    <ExternalLink aria-hidden="true" className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </Page>
  )
}

function Section({ id, title, description, children }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <Card as="section" aria-labelledby={`titre-${id}`} padding="md">
      <CardHeader title={<span id={`titre-${id}`}>{title}</span>} description={description} />
      {children}
    </Card>
  )
}

async function ProfileSection() {
  const { user, profile } = await requireProfile()
  return (
    <Card as="section" aria-labelledby="titre-profil" padding="md">
      <CardHeader
        title={<span id="titre-profil">Mon profil</span>}
        description={
          <>
            Ce que les autres membres voient.{' '}
            <Link href={`/u/${profile.username}`} className="link">
              Voir mon profil
            </Link>
          </>
        }
      />
      <ProfileSettingsForm
        seed={user.id}
        defaults={{
          username: profile.username,
          display_name: profile.display_name,
          avatar_path: profile.avatar_path,
          bio: profile.bio ?? '',
          job_search: profile.job_search ?? '',
          city: profile.city ?? '',
          status: profile.status,
          help_topics: profile.help_topics,
        }}
      />
    </Card>
  )
}

async function BlockedSection() {
  await requireProfile()
  const members = await listBlockedMembers()
  return (
    <Section id="bloques" title="Membres bloqués">
      <BlockedList members={members} />
    </Section>
  )
}

async function AccountSection() {
  const { user, profile } = await requireProfile()
  return (
    <Section
      id="compte"
      title="Mon compte"
      description={
        user.email ? (
          <>
            Connecté·e avec <span className="wrap-anywhere font-semibold text-ink">{user.email}</span>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-5">
        <form action="/auth/deconnexion" method="post">
          <Button type="submit" variant="secondary" icon={LogOut}>
            Se déconnecter
          </Button>
        </form>
        <div className="border-t border-line pt-5">
          <h3 className="font-bold text-ink">Supprimer mon compte</h3>
          <p className="mt-1 text-sm text-muted">
            Ton profil, tes posts, tes messages et tes photos sont effacés définitivement.{' '}
            <strong className="font-semibold text-ink">Pense à télécharger tes données avant de supprimer ton compte.</strong>
          </p>
          <div className="mt-3">
            <DeleteAccount username={profile.username} />
          </div>
        </div>
      </div>
    </Section>
  )
}

function ProfileFormFallback() {
  return (
    <Card padding="md" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement de ton profil…
      </p>
      <Skeleton className="h-6 w-32" />
      <div className="mt-6 flex items-center gap-4">
        <Skeleton className="size-24 rounded-full" />
        <Skeleton className="h-9 w-40 rounded-full" />
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="mt-6 flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-12 w-full rounded-field" />
        </div>
      ))}
    </Card>
  )
}

function SectionFallback({ title }: { title: string }) {
  return (
    <Card padding="md" aria-busy="true">
      <h2 className="text-lg leading-tight font-bold text-ink">{title}</h2>
      <Skeleton className="mt-4 h-4 w-3/4" />
      <Skeleton className="mt-3 h-11 w-40 rounded-full" />
    </Card>
  )
}
