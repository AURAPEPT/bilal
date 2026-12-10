import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Heart, MapPin, MessageCircle, Search, Share2 } from 'lucide-react'
import { AppShell } from '@/components/shell/app-shell'
import { Page } from '@/components/shell/page'
import { PageHeader } from '@/components/shell/page-header'
import { RailSection, RightRail } from '@/components/shell/right-rail'
import { CategoryBadge, ContractBadge, type ContractType, type PostCategory } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IconButton } from '@/components/ui/icon-button'
import { RelativeTime } from '@/components/ui/relative-time'
import { TabsNav } from '@/components/ui/tabs'
import { UserChip } from '@/components/ui/user-chip'

export const metadata: Metadata = {
  title: 'Aperçu de la coquille',
  robots: { index: false, follow: false },
}

const posts: { author: string; username: string; date: string; category: PostCategory; body: string }[] = [
  {
    author: 'Yanis',
    username: 'yanis_92',
    date: '2026-12-04T08:40:00+01:00',
    category: 'tip',
    body: 'Exemple de post : texte de démonstration pour voir la carte, les marges et la typographie dans la coquille.',
  },
  {
    author: 'Camille Martin',
    username: 'cam',
    date: '2026-12-03T17:05:00+01:00',
    category: 'moral',
    body: 'Deuxième exemple, un peu plus long, pour vérifier le rythme vertical du fil et le retour à la ligne sur mobile comme sur grand écran.',
  },
  {
    author: 'Sofiane',
    username: 'sof',
    date: '2026-11-28T11:20:00+01:00',
    category: 'sortie',
    body: 'Troisième exemple.',
  },
]

const offers: { title: string; city: string; contract: ContractType }[] = [
  { title: 'Exemple d’offre', city: 'Ville', contract: 'alternance' },
  { title: 'Autre exemple', city: 'Ville', contract: 'interim' },
  { title: 'Troisième exemple', city: 'Ville', contract: 'cdi' },
]

/**
 * Aperçu de développement de l'AppShell avec des données factices (les vraies
 * routes (app) exigent une session). Superposé à la mise en page publique.
 */
export default function CoquillePreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound()

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-bg">
      <AppShell
        viewer={{ username: 'lina_b', displayName: 'Lina Benali' }}
        unreadNotifications={3}
        unreadMessages={2}
        isModerator
        activePath="/fil"
      >
        <Page
          rail={
            <RightRail>
              <RailSection
                title="Bons plans du jour"
                action={
                  <Button href="/design/coquille" size="sm" variant="ghost">
                    Tout voir
                  </Button>
                }
              >
                <ul className="flex flex-col divide-y divide-line">
                  {offers.map((offer) => (
                    <li key={offer.title} className="flex flex-col items-start gap-1.5 py-3 first:pt-0 last:pb-0">
                      <ContractBadge contract={offer.contract} size="sm" />
                      <p className="font-semibold text-ink">{offer.title}</p>
                      <p className="flex items-center gap-1 text-sm text-muted">
                        <MapPin aria-hidden="true" className="size-4" />
                        {offer.city}
                      </p>
                    </li>
                  ))}
                </ul>
              </RailSection>
              <RailSection title="Astuce du moment">
                <p className="text-[0.9375rem] text-muted">Bloc secondaire du rail : visible seulement à partir de 1280 px.</p>
              </RailSection>
            </RightRail>
          }
        >
          <PageHeader
            title="Fil"
            actions={<IconButton icon={Search} label="Rechercher dans le fil" variant="secondary" />}
            tabs={
              <TabsNav
                label="Filtrer le fil"
                activeHref="/fil"
                items={[
                  { href: '/fil', label: 'Pour toi' },
                  { href: '/fil?vue=amis', label: 'Amis' },
                  { href: '/fil?vue=astuces', label: 'Astuces' },
                ]}
              />
            }
          />
          <div className="mt-2 flex flex-col gap-4">
            {posts.map((post) => (
              <Card as="article" key={post.username}>
                <UserChip
                  user={{ username: post.username, displayName: post.author }}
                  href={null}
                  meta={<RelativeTime date={post.date} variant="compact" />}
                  trailing={<CategoryBadge category={post.category} size="sm" />}
                />
                <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">{post.body}</p>
                <div className="-mb-1 -ml-2 mt-3 flex items-center gap-1 text-muted">
                  <IconButton icon={Heart} label="J’aime" size="sm" />
                  <IconButton icon={MessageCircle} label="Commenter" size="sm" />
                  <IconButton icon={Share2} label="Partager" size="sm" />
                </div>
              </Card>
            ))}
          </div>
        </Page>
      </AppShell>
    </div>
  )
}
