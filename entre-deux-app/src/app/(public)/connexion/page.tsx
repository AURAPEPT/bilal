import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { BriefcaseBusiness, CircleAlert, HeartHandshake, MessagesSquare, ShieldCheck } from 'lucide-react'
import { MIN_SIGNUP_AGE } from '@/config/policy'
import { cn } from '@/lib/cn'
import { Divider } from '@/components/ui/divider'
import { LogoMark } from '@/components/ui/logo'
import { Skeleton } from '@/components/ui/skeleton'
import { MagicLinkForm } from '@/components/auth/magic-link-form'
import { OAuthButtons } from '@/components/auth/oauth-buttons'
import { isLoginErrorCode, LOGIN_ERROR_MESSAGES, safeNextPath } from '@/lib/profiles/auth-redirect'

export const metadata: Metadata = {
  title: 'Connexion',
  description: 'Connecte-toi ou crée ton compte Entre-Deux avec Google, Apple ou un lien par e-mail.',
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const PERKS = [
  {
    icon: BriefcaseBusiness,
    tone: 'bg-sun',
    title: 'Des bons plans taff',
    text: 'Intérim, CDD, alternance, saisonnier : les offres repérées par d’autres jeunes.',
  },
  {
    icon: MessagesSquare,
    tone: 'bg-sky',
    title: 'De l’entraide',
    text: 'Des conseils pour le CV, les entretiens et le moral, entre personnes qui vivent la même chose.',
  },
  {
    icon: ShieldCheck,
    tone: 'bg-mint',
    title: 'Un espace sûr',
    text: 'Signaler, bloquer, supprimer : tout est à portée de main, à tout moment.',
  },
] as const

export default function ConnexionPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="relative isolate overflow-hidden">
      {/* Décor : deux taches de couleur, purement visuelles. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-24 -top-24 size-72 rounded-full bg-accent-soft blur-3xl sm:size-96" />
        <div className="absolute -bottom-32 -right-24 size-80 rounded-full bg-discut-soft blur-3xl sm:size-[28rem]" />
      </div>

      <div className="mx-auto grid min-h-[calc(100dvh-4rem)] max-w-6xl items-center gap-10 px-4 py-8 sm:px-6 md:py-14 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-16">
        <section
          aria-labelledby="titre-connexion"
          className="mx-auto w-full max-w-md sm:rounded-[1.75rem] sm:border sm:border-line sm:bg-surface sm:p-8 sm:shadow-card"
        >
          <LogoMark className="size-12 -rotate-6" />
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-accent-text">Connexion ou inscription</p>
          <h1 id="titre-connexion" className="mt-1 text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-ink">
            Content de te voir
          </h1>
          <p className="mt-2 text-muted">
            Un seul compte pour échanger des bons plans, des conseils et du soutien avec d’autres jeunes qui cherchent du taff.
          </p>

          <div className="mt-7">
            <Suspense fallback={<LoginOptionsFallback />}>
              <LoginOptions searchParams={searchParams} />
            </Suspense>
          </div>

          <p className="mt-7 text-sm text-muted">
            Entre-Deux est réservé aux personnes de {MIN_SIGNUP_AGE} ans et plus. À la création de ton compte, on te
            demandera d’accepter les{' '}
            <Link href="/cgu" className="link">
              conditions d’utilisation
            </Link>{' '}
            et la{' '}
            <Link href="/confidentialite" className="link">
              politique de confidentialité
            </Link>
            .
          </p>
        </section>

        <aside aria-labelledby="titre-promesse" className="hidden lg:block">
          <h2 id="titre-promesse" className="display-tight text-[3.25rem] leading-[0.95] text-ink">
            Chercher du taff,
            <br />
            <span className="text-accent-text">mais pas tout seul.</span>
          </h2>
          <ul className="mt-10 flex max-w-lg flex-col gap-5">
            {PERKS.map(({ icon: Icon, tone, title, text }, index) => (
              <li key={title} className="flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-12 shrink-0 items-center justify-center rounded-2xl border-2 border-sticker-ink text-sticker-ink shadow-sticker-sm',
                    tone,
                    index % 2 === 0 ? '-rotate-6' : 'rotate-3',
                  )}
                >
                  <Icon className="size-6" strokeWidth={2.25} />
                </span>
                <span>
                  <span className="block text-lg font-bold text-ink">{title}</span>
                  <span className="block text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-10 flex items-center gap-2 text-sm text-muted">
            <HeartHandshake aria-hidden="true" className="size-4 text-accent-text" />
            Ici, on se tutoie et on s’entraide.
          </p>
        </aside>
      </div>
    </div>
  )
}

/** Options de connexion (lit `?next=` et `?error=` : rendu à la requête, sous Suspense). */
async function LoginOptions({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const next = safeNextPath(first(params.next))
  const errorCode = first(params.error)
  const error = isLoginErrorCode(errorCode) ? LOGIN_ERROR_MESSAGES[errorCode] : errorCode ? LOGIN_ERROR_MESSAGES.connexion : null

  return (
    <div className="flex flex-col gap-5">
      {error ? (
        <p role="alert" className="flex items-start gap-2.5 rounded-2xl bg-danger-soft px-4 py-3 text-[0.9375rem] font-medium text-danger">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      <OAuthButtons next={next} />
      <Divider label="ou" />
      <MagicLinkForm next={next} />
    </div>
  )
}

function LoginOptionsFallback() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement des options de connexion…
      </p>
      <Skeleton className="h-13 w-full rounded-full" />
      <Skeleton className="h-13 w-full rounded-full" />
      <Divider label="ou" />
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-12 w-full rounded-field" />
      <Skeleton className="h-13 w-full rounded-full" />
    </div>
  )
}
