import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { Bell, Inbox, MessageCircle, Plus, Search, Send, Smile, Sparkles, UserPlus } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Avatar, AvatarStack } from '@/components/ui/avatar'
import {
  Badge,
  CategoryBadge,
  Chip,
  ContractBadge,
  CATEGORY_HINTS,
  CATEGORY_OPTIONS,
  CONTRACT_OPTIONS,
  type ContractType,
  type PostCategory,
} from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Divider } from '@/components/ui/divider'
import { EmptyState } from '@/components/ui/empty-state'
import { Field } from '@/components/ui/field'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Logo, LogoMark } from '@/components/ui/logo'
import { MediaGrid, type MediaItem } from '@/components/ui/media-grid'
import { RelativeTime } from '@/components/ui/relative-time'
import { Select } from '@/components/ui/select'
import { Skeleton, SkeletonPost, SkeletonText } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { TabsNav } from '@/components/ui/tabs'
import { ThemeSwitch } from '@/components/ui/theme'
import { UserChip } from '@/components/ui/user-chip'
import { PageHeader } from '@/components/shell/page-header'
import { ComposerDemo, OverlayDemos, TabsDemo } from './demos'

export const metadata: Metadata = {
  title: "Kit d'interface",
  robots: { index: false, follow: false },
}

/* Images de démonstration (SVG en data URI : aucune requête externe). */
function placeholder(from: string, to: string, width: number, height: number) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${from}'/><stop offset='1' stop-color='${to}'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/><circle cx='${width * 0.72}' cy='${height * 0.34}' r='${Math.min(width, height) * 0.16}' fill='#fff' fill-opacity='.45'/><path d='M0 ${height * 0.82} Q ${width * 0.3} ${height * 0.6} ${width * 0.55} ${height * 0.78} T ${width} ${height * 0.7} V ${height} H 0 Z' fill='#1d1b4b' fill-opacity='.25'/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const photos: MediaItem[] = [
  { url: placeholder('#ff5a46', '#ffd84d', 1200, 900), kind: 'image', width: 1200, height: 900, alt: 'Illustration corail et jaune' },
  { url: placeholder('#86cdff', '#bfaeff', 900, 1200), kind: 'image', width: 900, height: 1200, alt: 'Illustration bleue et lilas' },
  { url: placeholder('#5ee6b0', '#86cdff', 1200, 800), kind: 'image', width: 1200, height: 800, alt: 'Illustration menthe' },
  { url: placeholder('#ffa6c9', '#ffaa5c', 1000, 1000), kind: 'image', width: 1000, height: 1000, alt: 'Illustration rose' },
]

const sections = [
  ['couleurs', 'Couleurs'],
  ['typo', 'Typographie'],
  ['boutons', 'Boutons'],
  ['etiquettes', 'Étiquettes'],
  ['champs', 'Champs'],
  ['membres', 'Membres'],
  ['cartes', 'Cartes et états'],
  ['navigation', 'Navigation'],
  ['superpositions', 'Superpositions'],
  ['medias', 'Médias'],
] as const

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`titre-${id}`} className="scroll-mt-24 border-t border-line py-10">
      <h2 id={`titre-${id}`} className="text-2xl font-bold text-ink">
        {title}
      </h2>
      <div className="mt-6 flex flex-col gap-6">{children}</div>
    </section>
  )
}

function Row({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div>
      <h3 className="mb-3 font-sans text-xs font-bold uppercase tracking-[0.12em] text-muted">{label}</h3>
      <div className={cn('flex flex-wrap items-center gap-3', className)}>{children}</div>
    </div>
  )
}

function Swatch({ name, className, ink = 'text-ink' }: { name: string; className: string; ink?: string }) {
  return (
    <div className="flex w-28 flex-col gap-1.5">
      <div className={cn('flex h-16 items-end rounded-2xl border border-line p-2 text-xs font-bold', className, ink)}>Aa</div>
      <code className="text-xs text-muted">{name}</code>
    </div>
  )
}

const CATEGORIES = CATEGORY_OPTIONS.map((o) => o.value as PostCategory)
const CONTRACTS = CONTRACT_OPTIONS.map((o) => o.value as ContractType)

export default function DesignPage() {
  if (process.env.NODE_ENV === 'production') notFound()

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
      <PageHeader
        eyebrow="Réservé au développement"
        title="Kit d’interface Entre-Deux"
        description="Tous les composants de src/components/ui, dans les deux thèmes. Doc : docs/DESIGN.md."
        sticky={false}
        actions={
          <Button href="/design/coquille" variant="secondary" size="sm">
            Voir la coquille
          </Button>
        }
      />
      <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Sections de la galerie" className="-mx-1 overflow-x-auto px-1 scrollbar-none">
          <ul className="flex gap-1">
            {sections.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="inline-flex h-10 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-ink"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <ThemeSwitch className="sm:w-72" />
      </div>

      <Section id="couleurs" title="Couleurs">
        <Row label="Surfaces et texte">
          <Swatch name="bg" className="bg-bg" />
          <Swatch name="surface" className="bg-surface" />
          <Swatch name="surface-2" className="bg-surface-2" />
          <Swatch name="surface-3" className="bg-surface-3" />
          <Swatch name="line" className="bg-line" />
          <Swatch name="ink" className="bg-ink" ink="text-bg" />
          <Swatch name="muted" className="bg-muted" ink="text-bg" />
        </Row>
        <Row label="Accent et états">
          <Swatch name="accent" className="bg-accent" ink="text-accent-ink" />
          <Swatch name="accent-soft" className="bg-accent-soft" ink="text-accent-text" />
          <Swatch name="danger" className="bg-danger" ink="text-danger-ink" />
          <Swatch name="success-soft" className="bg-success-soft" ink="text-success" />
          <Swatch name="warning-soft" className="bg-warning-soft" ink="text-warning" />
        </Row>
        <Row label="Stickers (fixes, texte sticker-ink)">
          {(['sun', 'mint', 'sky', 'lilac', 'rose', 'tangerine'] as const).map((name) => (
            <Swatch
              key={name}
              name={name}
              ink="text-sticker-ink"
              className={
                { sun: 'bg-sun', mint: 'bg-mint', sky: 'bg-sky', lilac: 'bg-lilac', rose: 'bg-rose', tangerine: 'bg-tangerine' }[name]
              }
            />
          ))}
        </Row>
      </Section>

      <Section id="typo" title="Typographie">
        <p className="display-tight text-display text-ink">Entre deux taffs.</p>
        <div className="flex flex-col gap-2">
          <p className="text-[2rem] leading-tight font-extrabold tracking-[-0.025em] font-display">Titre de page — Bricolage Grotesque</p>
          <p className="font-display text-2xl font-bold">Titre de section</p>
          <p className="font-display text-lg font-bold">Titre de carte</p>
          <p className="max-w-prose text-base">
            Texte courant en Figtree : lisible, rond, chaleureux. Les dates sont relatives (
            <RelativeTime date="2026-12-04T09:30:00+01:00" />) et les liens{' '}
            <a className="link" href="#typo">
              ressemblent à ça
            </a>
            .
          </p>
          <p className="text-sm text-muted">Texte secondaire (muted) — métadonnées, aides, horodatages.</p>
        </div>
      </Section>

      <Section id="boutons" title="Boutons">
        <Row label="Variantes">
          <Button icon={Plus}>Poster</Button>
          <Button variant="secondary">Annuler</Button>
          <Button variant="soft" icon={Sparkles}>
            Intéressé·e
          </Button>
          <Button variant="ghost">Voir plus</Button>
          <Button variant="danger">Supprimer</Button>
        </Row>
        <Row label="Tailles et états">
          <Button size="sm">Petit</Button>
          <Button size="md">Moyen</Button>
          <Button size="lg">Grand</Button>
          <Button loading loadingText="Publication…">
            Publier
          </Button>
          <Button disabled>Désactivé</Button>
          <Button href="https://www.insee.fr" variant="ghost" iconRight={Send}>
            Lien externe
          </Button>
        </Row>
        <Row label="Boutons icône">
          <IconButton icon={Bell} label="Notifications, 3 non lues" badge={3} />
          <IconButton icon={MessageCircle} label="Messages" badge />
          <IconButton icon={Search} label="Rechercher" variant="secondary" />
          <IconButton icon={Smile} label="Réagir" variant="soft" />
          <IconButton icon={Plus} label="Poster" variant="primary" size="lg" />
          <IconButton icon={UserPlus} label="Ajouter en ami" size="sm" />
        </Row>
      </Section>

      <Section id="etiquettes" title="Étiquettes">
        <Row label="Catégories de post">
          {CATEGORIES.map((category) => (
            <CategoryBadge key={category} category={category} />
          ))}
        </Row>
        <Row label="Contrats (stickers)">
          {CONTRACTS.map((contract) => (
            <ContractBadge key={contract} contract={contract} />
          ))}
          <ContractBadge contract="cdi" tilt />
          <ContractBadge contract="alternance" variant="soft" />
        </Row>
        <Row label="Statuts">
          <Badge>Brouillon</Badge>
          <Badge tone="accent">Nouveau</Badge>
          <Badge tone="success">Envoyé</Badge>
          <Badge tone="warning">En attente</Badge>
          <Badge tone="danger">Signalé</Badge>
          <Badge tone="accent" variant="solid" size="sm">
            3
          </Badge>
        </Row>
        <Row label="Filtres (Chip)">
          <Chip selected>Tout</Chip>
          <Chip>Amis</Chip>
          <Chip tone="interim" selected>
            Intérim
          </Chip>
          <Chip count={12}>Lyon</Chip>
          <Chip href="/design#etiquettes">Lien</Chip>
        </Row>
      </Section>

      <Section id="champs" title="Champs">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Pseudo" hint="3 à 20 caractères : lettres minuscules, chiffres ou _" required>
            <Input name="username" autoComplete="username" placeholder="ex. lina_b" />
          </Field>
          <Field label="Ville" error="Indique une ville pour voir les offres près de chez toi.">
            <Input name="city" defaultValue="Lyo" />
          </Field>
          <Field label="Type de contrat">
            <Select name="contract" placeholder="Choisis un contrat" options={CONTRACT_OPTIONS} />
          </Field>
          <Field label="Rechercher un membre" hideLabel>
            <Input type="search" icon={Search} pill placeholder="Rechercher un membre" />
          </Field>
        </div>
        <ComposerDemo />
        <div className="grid gap-4 md:grid-cols-2">
          <Checkbox name="terms" label="J’accepte les conditions d’utilisation" description="Tu peux les relire quand tu veux." />
          <Checkbox name="age" label="J’atteste avoir l’âge minimum requis" error="Coche cette case pour continuer." />
          <Switch name="private" label="Groupe privé" description="Les demandes d’adhésion doivent être validées." />
          <Switch name="notif" label="Notifications par e-mail" defaultChecked />
        </div>
        <p className="text-sm text-muted">Indices de catégorie : {Object.values(CATEGORY_HINTS).join(' · ')}</p>
      </Section>

      <Section id="membres" title="Membres">
        <Row label="Avatars (initiales en squircle, couleur stable)">
          <Avatar name="Lina Benali" seed="lina_b" size="xs" />
          <Avatar name="Lina Benali" seed="lina_b" size="sm" />
          <Avatar name="Yanis" seed="yanis_92" size="md" online />
          <Avatar name="Camille Martin" seed="cam" size="lg" />
          <Avatar name="Sofiane" seed="sof" size="xl" src={photos[0].url} />
          <Avatar name="Inès" seed="ines" size="2xl" />
        </Row>
        <Row label="Groupe">
          <AvatarStack
            people={[
              { name: 'Lina', seed: 'lina_b' },
              { name: 'Yanis', seed: 'yanis_92' },
              { name: 'Camille', seed: 'cam' },
              { name: 'Sofiane', seed: 'sof' },
              { name: 'Inès', seed: 'ines' },
              { name: 'Noah', seed: 'noah' },
            ]}
          />
        </Row>
        <Card padding="md" className="flex flex-col gap-4">
          <UserChip
            user={{ username: 'lina_b', displayName: 'Lina Benali' }}
            meta={<RelativeTime date="2026-12-04T08:10:00+01:00" variant="compact" />}
            trailing={<CategoryBadge category="tip" size="sm" />}
          />
          <Divider />
          <UserChip user={{ username: 'yanis_92', displayName: 'Yanis' }} online size="lg" meta="Cherche une alternance en logistique" />
          <Divider label="ou" />
          <UserChip
            user={{ username: 'cam', displayName: 'Camille Martin' }}
            size="sm"
            meta={<RelativeTime date="2026-11-20T12:00:00+01:00" />}
            trailing={
              <Button size="sm" variant="soft" icon={UserPlus}>
                Ajouter
              </Button>
            }
          />
        </Card>
      </Section>

      <Section id="cartes" title="Cartes et états">
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader
              title="Carte standard"
              description="Posts, offres, blocs du rail."
              action={
                <Button size="sm" variant="ghost">
                  Tout voir
                </Button>
              }
            />
            <SkeletonText lines={2} />
          </Card>
          <Card variant="muted">
            <CardHeader title="Carte en retrait" as="h3" />
            <p className="text-muted">Encarts d’information, sous-sections.</p>
          </Card>
          <Card variant="sticker">
            <CardHeader title="Carte sticker" as="h3" />
            <p className="text-muted">Mise en avant ponctuelle : à doser.</p>
          </Card>
          <Card variant="accent">
            <p className="font-display text-xl font-bold">Carte corail</p>
            <p className="mt-1 font-medium">Appel à l’action fort (une par écran au plus).</p>
          </Card>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Card padding="none">
            <EmptyState
              icon={Inbox}
              tone="sky"
              title="Pas encore de message"
              description="Écris à un·e ami·e pour lancer la discussion."
              action={
                <Button href="/design#cartes" size="sm">
                  Voir mes amis
                </Button>
              }
            />
          </Card>
          <div className="flex flex-col gap-4">
            <SkeletonPost />
            <div className="flex items-center gap-4">
              <Spinner size="sm" />
              <Spinner size="md" />
              <Spinner size="lg" />
              <Skeleton circle className="size-10" />
              <Skeleton className="h-4 w-40" />
            </div>
          </div>
        </div>
      </Section>

      <Section id="navigation" title="Navigation">
        <Row label="Onglets-liens (TabsNav)">
          <TabsNav
            label="Sections des amis"
            activeHref="/design?onglet=amis"
            items={[
              { href: '/design?onglet=amis', label: 'Mes amis' },
              { href: '/design?onglet=demandes', label: 'Demandes', count: 2 },
              { href: '/design?onglet=suggestions', label: 'Suggestions' },
            ]}
          />
        </Row>
        <Row label="Onglets ARIA (Tabs) + filtres bascule">
          <div className="w-full">
            <TabsDemo />
          </div>
        </Row>
        <Row label="Logo">
          <Logo size="lg" />
          <Logo size="md" />
          <Logo variant="wordmark" size="sm" />
          <LogoMark className="size-10" title="Entre-Deux" />
        </Row>
      </Section>

      <Section id="superpositions" title="Superpositions">
        <OverlayDemos />
      </Section>

      <Section id="medias" title="Médias">
        <div className="grid gap-6 md:grid-cols-2">
          <MediaGrid items={photos.slice(0, 1)} label="Photo de Lina" />
          <MediaGrid items={photos.slice(0, 2)} label="Photo de Lina" />
          <MediaGrid items={photos.slice(0, 3)} label="Photo de Lina" />
          <MediaGrid items={photos} label="Photo de Lina" />
          <MediaGrid items={[{ url: '/media-introuvable.jpg', kind: 'image', alt: 'Image manquante' }]} label="Photo" />
        </div>
      </Section>
    </div>
  )
}
