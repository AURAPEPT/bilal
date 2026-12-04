import type { ReactNode } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  BriefcaseBusiness,
  Download,
  Flag,
  Hand,
  Heart,
  HeartHandshake,
  Lightbulb,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Rocket,
  Share2,
  Smile,
  Sparkles,
  UserRoundPlus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { Badge, CategoryBadge, ContractBadge, type ContractType, type PostCategory } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LogoMark } from '@/components/ui/logo'

const CATEGORIES: PostCategory[] = ['tip', 'discut', 'sortie', 'moral']
const CONTRACTS: ContractType[] = ['interim', 'cdd', 'cdi', 'alternance', 'saisonnier']

/** Teintes « sticker » des pastilles d'icônes. */
const stickerTones = {
  sun: 'bg-sun',
  sky: 'bg-sky',
  mint: 'bg-mint',
  lilac: 'bg-lilac',
  rose: 'bg-rose',
  tangerine: 'bg-tangerine',
} as const
type StickerTone = keyof typeof stickerTones

function IconSticker({ icon: Icon, tone, className }: { icon: LucideIcon; tone: StickerTone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-12 shrink-0 -rotate-6 items-center justify-center rounded-2xl border-2 border-sticker-ink text-sticker-ink shadow-sticker',
        stickerTones[tone],
        className,
      )}
    >
      <Icon className="size-6" strokeWidth={2.25} />
    </span>
  )
}

function SectionIntro({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-bold uppercase tracking-[0.14em] text-accent-text">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-[2rem] leading-[1.05] font-extrabold tracking-[-0.03em] text-ink sm:text-[2.5rem] md:text-5xl">
        {title}
      </h2>
      {children ? <p className="mt-4 text-lg text-muted">{children}</p> : null}
    </div>
  )
}

/* ---------------------------------------------------------------------------
   Héros
--------------------------------------------------------------------------- */

function Hero() {
  return (
    <section aria-labelledby="titre-accueil" className="relative overflow-x-clip">
      {/* Halos de couleur (décor) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -right-40 -top-48 size-[36rem] rounded-full bg-[radial-gradient(closest-side,var(--accent),transparent)] opacity-25" />
        <div className="absolute -left-56 top-1/3 size-[32rem] rounded-full bg-[radial-gradient(closest-side,var(--lilac),transparent)] opacity-20" />
        <div className="absolute bottom-[-12rem] right-1/4 size-[28rem] rounded-full bg-[radial-gradient(closest-side,var(--sun),transparent)] opacity-15" />
      </div>

      <div className="relative mx-auto grid max-w-6xl gap-14 px-4 pb-16 pt-10 sm:px-6 md:pt-16 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-center lg:gap-8 lg:pb-24 lg:pt-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3.5 py-1.5 text-sm font-semibold text-muted">
            <Sparkles aria-hidden="true" className="size-4 text-accent-text" />
            Le réseau d’entraide pour trouver du taff
          </p>
          <h1 id="titre-accueil" className="display-tight mt-6 text-display text-ink">
            Entre deux taffs, pas entre{' '}
            <span className="relative inline-block -rotate-2 rounded-[0.18em] border-[0.05em] border-sticker-ink bg-sun px-[0.12em] pb-[0.05em] text-sticker-ink shadow-[0.06em_0.07em_0_0_var(--sticker-shadow)]">
              quatre murs.
            </span>
          </h1>
          <p className="mt-7 max-w-xl text-lg text-muted md:text-xl">
            Entre-Deux, c’est le réseau social des jeunes qui cherchent du boulot&nbsp;: des bons plans, des conseils, et des gens qui
            comprennent. Sans jugement.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button href="/connexion" size="lg" iconRight={ArrowRight}>
              Créer mon compte
            </Button>
            <Button href="/connexion" size="lg" variant="secondary">
              J’ai déjà un compte
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted">Connexion avec Google, Apple ou par e-mail.</p>
        </div>

        <HeroCollage />
      </div>
    </section>
  )
}

/** Collage décoratif façon stickers (aucun contenu réel : formes et étiquettes). */
function HeroCollage() {
  const bar = 'rounded-full bg-surface-3'
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-[13/15] w-full max-w-[26rem] select-none">
      {/* Carte « post » */}
      <div className="absolute left-[3%] top-[10%] w-[78%] -rotate-3 rounded-card border border-line bg-surface p-4 shadow-pop sm:p-5">
        <div className="flex items-center gap-3">
          <span className="size-11 shrink-0 rounded-[35%] bg-lilac" />
          <div className="flex-1 space-y-2">
            <div className={cn(bar, 'h-3 w-24')} />
            <div className={cn(bar, 'h-2.5 w-14 opacity-70')} />
          </div>
          <CategoryBadge category="tip" size="sm" />
        </div>
        <div className="mt-5 space-y-2.5">
          <div className={cn(bar, 'h-3')} />
          <div className={cn(bar, 'h-3 w-11/12')} />
          <div className={cn(bar, 'h-3 w-3/5')} />
        </div>
        <div className="mt-5 flex items-center gap-5 text-muted">
          <Heart className="size-5 fill-accent text-accent" />
          <MessageCircle className="size-5" />
          <Share2 className="size-5" />
        </div>
      </div>

      {/* Carte « offre » */}
      <div className="absolute bottom-[4%] right-0 w-[70%] rotate-[4deg] rounded-card border-2 border-sticker-ink bg-surface p-4 shadow-sticker">
        <div className="flex flex-wrap items-center gap-2">
          <ContractBadge contract="cdi" size="sm" />
          <ContractBadge contract="alternance" size="sm" />
        </div>
        <div className={cn(bar, 'mt-4 h-3 w-4/5')} />
        <div className="mt-2.5 flex items-center gap-1.5 text-muted">
          <MapPin className="size-4" />
          <div className={cn(bar, 'h-2.5 w-20')} />
        </div>
        <div className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-bold text-accent-ink">
          <Hand className="size-4" />
          Intéressé·e
        </div>
      </div>

      {/* Bulle de discussion */}
      <div className="absolute right-[3%] top-0 rotate-[8deg] rounded-[1.25rem] rounded-br-md border-2 border-sticker-ink bg-sky px-4 py-3.5 shadow-sticker">
        <span className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-sticker-ink/75" />
          <span className="size-2.5 rounded-full bg-sticker-ink/55" />
          <span className="size-2.5 rounded-full bg-sticker-ink/35" />
        </span>
      </div>

      {/* Stickers */}
      <Badge
        tone="moral"
        variant="solid"
        icon={HeartHandshake}
        className="absolute left-[8%] top-[1%] -rotate-6 border-2 border-sticker-ink shadow-sticker-sm"
      >
        Moral
      </Badge>
      <Badge
        tone="saisonnier"
        variant="solid"
        className="absolute right-[5%] top-[44%] rotate-6 border-2 border-sticker-ink shadow-sticker-sm"
      >
        Saisonnier
      </Badge>
      <Badge
        tone="interim"
        variant="solid"
        className="absolute left-[2%] top-[66%] -rotate-12 border-2 border-sticker-ink shadow-sticker-sm"
      >
        Intérim
      </Badge>
      <LogoMark className="absolute bottom-[3%] left-[7%] size-14 -rotate-12 drop-shadow-[3px_3px_0_var(--sticker-shadow)] sm:size-16" />
      <svg viewBox="0 0 24 24" className="absolute left-[46%] top-[1%] size-7 text-accent sm:size-8" fill="currentColor">
        <path d="M12 0c.6 5.6 2.4 8.4 7.6 9.6L24 12l-4.4 1.4c-5.2 1.2-7 4-7.6 9.6-.6-5.6-2.4-8.4-7.6-9.6L0 12l4.4-1.4C9.6 9.4 11.4 6.6 12 0Z" />
      </svg>
    </div>
  )
}

/* ---------------------------------------------------------------------------
   Ce que tu fais sur Entre-Deux
--------------------------------------------------------------------------- */

const features: {
  icon: LucideIcon
  tone: StickerTone
  title: string
  text: string
  extra?: ReactNode
}[] = [
  {
    icon: Lightbulb,
    tone: 'sun',
    title: 'Le fil d’entraide',
    text: 'Pose tes questions, partage tes astuces, tes galères et tes victoires. Ici, on se répond, on ne se juge pas.',
    extra: CATEGORIES.map((category) => <CategoryBadge key={category} category={category} />),
  },
  {
    icon: BriefcaseBusiness,
    tone: 'tangerine',
    title: 'Les bons plans taff',
    text: 'Une offre repérée ? Partage-la. Filtre celles des autres selon le contrat, et dis-leur que tu es intéressé·e.',
    extra: CONTRACTS.map((contract) => <ContractBadge key={contract} contract={contract} />),
  },
  {
    icon: MessageCircle,
    tone: 'sky',
    title: 'Messages et groupes de discussion',
    text: 'Écris à tes amis en privé, ou monte un groupe pour préparer un entretien à plusieurs. Photos comprises.',
  },
  {
    icon: UsersRound,
    tone: 'lilac',
    title: 'Les communautés',
    text: 'Rejoins des groupes par métier, par ville ou par envie. Chacun a son propre fil, public ou privé.',
  },
]

function Features() {
  return (
    <section aria-labelledby="titre-fonctions" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <SectionIntro id="titre-fonctions" eyebrow="Ce que tu trouves ici" title="De l’entraide, des offres, et des gens à qui parler.">
        Un endroit pour chercher du travail sans le faire seul·e dans ton coin.
      </SectionIntro>
      <ul className="mt-10 grid gap-4 md:grid-cols-2 md:gap-5">
        {features.map(({ icon, tone, title, text, extra }) => (
          <li key={title}>
            <Card padding="lg" className="flex h-full flex-col">
              <IconSticker icon={icon} tone={tone} />
              <h3 className="mt-6 text-xl leading-tight font-bold text-ink md:text-2xl">{title}</h3>
              <p className="mt-2 text-muted">{text}</p>
              {extra ? <div className="mt-auto flex flex-wrap gap-2 pt-6">{extra}</div> : null}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------------------------------------------------------------------------
   Pourquoi (chiffre Insee : formulation et source validées, ne pas modifier)
--------------------------------------------------------------------------- */

function Why() {
  return (
    <section aria-labelledby="titre-pourquoi" className="mx-auto max-w-6xl px-4 sm:px-6">
      <div className="relative overflow-hidden rounded-[2rem] bg-surface-2 px-6 py-10 sm:px-10 md:px-14 md:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[radial-gradient(closest-side,var(--sky),transparent)] opacity-20"
        />
        <h2 id="titre-pourquoi" className="relative text-sm font-bold uppercase tracking-[0.14em] text-accent-text">
          Pourquoi Entre-Deux
        </h2>
        <figure className="relative mt-5 max-w-3xl">
          <p className="font-display text-[1.625rem] leading-[1.2] font-bold tracking-[-0.02em] text-ink tabular-nums sm:text-3xl md:text-[2.25rem]">
            21,0&nbsp;% des 15-24&nbsp;ans actifs sont au chômage, contre 7,3&nbsp;% des 25-49&nbsp;ans
          </p>
          <figcaption className="mt-4 text-sm text-muted">
            Source&nbsp;:{' '}
            <a href="https://www.insee.fr/fr/statistiques/9118603" target="_blank" rel="noopener noreferrer" className="link">
              Insee, Informations rapides n°&nbsp;270, 10&nbsp;novembre 2026
              <ArrowUpRight aria-hidden="true" className="ml-0.5 inline size-3.5 align-[-0.1em]" />
              <span className="sr-only"> (s’ouvre dans un nouvel onglet)</span>
            </a>{' '}
            (chômage au sens du BIT, 3<sup>e</sup>&nbsp;trimestre 2026)
          </figcaption>
        </figure>
        <p className="relative mt-8 max-w-2xl text-lg text-ink">
          Quand on débute, trouver sa place prend souvent du temps. Ce n’est pas une question de valeur. Entre-Deux est là pour que ce
          passage se vive à plusieurs&nbsp;: on partage les pistes, les conseils, et les coups de mou.
        </p>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------------------
   Sécurité et bienveillance
--------------------------------------------------------------------------- */

const safety: {
  icon: LucideIcon
  tone: StickerTone
  title: string
  text: ReactNode
}[] = [
  {
    icon: HeartHandshake,
    tone: 'rose',
    title: 'Bienveillance d’abord',
    text: (
      <>
        Pas de moqueries, pas de leçons. Les{' '}
        <Link href="/regles" className="link">
          règles de la communauté
        </Link>{' '}
        sont claires et valent pour tout le monde.
      </>
    ),
  },
  {
    icon: Flag,
    tone: 'sun',
    title: 'Signaler, bloquer',
    text: 'Un contenu te dérange ? Signale-le. Une personne bloquée ne voit plus rien de toi et ne peut plus t’écrire.',
  },
  {
    icon: LockKeyhole,
    tone: 'sky',
    title: 'Réservé aux membres',
    text: 'Rien n’est visible sans compte. Les messages privés, c’est seulement entre amis.',
  },
  {
    icon: Download,
    tone: 'mint',
    title: 'Tes données, ton choix',
    text: 'Télécharge tes données ou supprime ton compte pour de bon, quand tu veux.',
  },
]

function Safety() {
  return (
    <section aria-labelledby="titre-securite" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <SectionIntro id="titre-securite" eyebrow="Un espace sûr" title="Ici, tu peux souffler.">
        Chercher du travail, c’est déjà assez dur. Pas besoin d’en rajouter.
      </SectionIntro>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {safety.map(({ icon, tone, title, text }) => (
          <li key={title} className="rounded-card border border-line bg-surface p-6">
            <IconSticker icon={icon} tone={tone} className="size-11 [&_svg]:size-5" />
            <h3 className="mt-5 text-lg leading-tight font-bold text-ink">{title}</h3>
            <p className="mt-2 text-[0.9375rem] text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------------------------------------------------------------------------
   Comment ça marche
--------------------------------------------------------------------------- */

const steps: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: UserRoundPlus,
    title: 'Crée ton compte',
    text: 'Avec Google, Apple ou ton e-mail.',
  },
  {
    icon: Smile,
    title: 'Présente-toi',
    text: 'Un pseudo, ce que tu cherches, ta ville. Tu partages ce que tu veux.',
  },
  {
    icon: Rocket,
    title: 'Lance-toi',
    text: 'Pose une question, partage un bon plan, ajoute des amis.',
  },
]

function HowItWorks() {
  return (
    <section aria-labelledby="titre-etapes" className="border-y border-line bg-surface/50">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20">
        <SectionIntro id="titre-etapes" eyebrow="Comment ça marche" title="Pas besoin de CV pour entrer." />
        <ol className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="relative flex gap-4 rounded-card bg-surface-2 p-5 md:flex-col md:p-6">
              <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-ink text-bg">
                <Icon className="size-6" />
              </span>
              <div>
                <h3 className="text-lg leading-tight font-bold text-ink">{title}</h3>
                <p className="mt-1.5 text-[0.9375rem] text-muted">{text}</p>
              </div>
              {index < steps.length - 1 ? (
                <ArrowRight
                  aria-hidden="true"
                  className="absolute -right-3.5 top-1/2 z-10 hidden size-7 -translate-y-1/2 rounded-full bg-bg p-1 text-muted md:block"
                />
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------------------
   Appel final
--------------------------------------------------------------------------- */

function FinalCta() {
  return (
    <section aria-labelledby="titre-rejoindre" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <div className="relative overflow-hidden rounded-[2rem] border-2 border-sticker-ink bg-accent px-6 py-12 text-accent-ink shadow-sticker sm:px-12 md:py-16">
        <svg
          aria-hidden="true"
          viewBox="0 0 48 16"
          className="pointer-events-none absolute -right-10 -top-6 w-60 -rotate-16 text-accent-ink opacity-[0.12] sm:-right-6 sm:top-6 md:w-80 lg:top-1/2 lg:right-12 lg:w-[24rem] lg:-translate-y-1/2"
          fill="currentColor"
        >
          <circle cx="6" cy="8" r="5" />
          <rect x="14" y="3" width="20" height="10" rx="5" />
          <circle cx="42" cy="8" r="5" />
        </svg>
        <h2
          id="titre-rejoindre"
          className="display-tight relative max-w-2xl text-[2.5rem] leading-[0.98] text-accent-ink sm:text-5xl md:text-6xl"
        >
          Ton prochain taff, on le cherche ensemble.
        </h2>
        <p className="relative mt-5 max-w-xl text-lg font-medium">
          Rejoins Entre-Deux en quelques clics. Et si ce n’est pas pour toi, tu supprimes ton compte quand tu veux.
        </p>
        <Button href="/connexion" size="lg" iconRight={ArrowRight} className="relative mt-8 bg-ink text-bg shadow-none hover:bg-ink/90">
          Créer mon compte
        </Button>
      </div>
    </section>
  )
}

export default function LandingPage() {
  return (
    <>
      <Hero />
      <Features />
      <Why />
      <Safety />
      <HowItWorks />
      <FinalCta />
    </>
  )
}
