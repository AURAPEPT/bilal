import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LogoMark } from '@/components/ui/logo'
import { Skeleton } from '@/components/ui/skeleton'
import { OnboardingForm } from '@/components/profile/onboarding-form'
import { requireUser } from '@/lib/auth'
import { DEFAULT_AFTER_LOGIN, safeNextPath } from '@/lib/profiles/auth-redirect'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Bienvenue',
  robots: { index: false, follow: false },
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>

/** Pseudo provisoire posé à l'inscription (u_ + 12 hexadécimaux) : on ne le propose pas. */
const PROVISIONAL_USERNAME = /^u_[0-9a-f]{12}$/
const PROVISIONAL_DISPLAY_NAME = 'Nouveau membre'

/*
 * Onboarding (propriétaire : agent COMPTES). Hors coquille : le layout (app) n'affiche que
 * <main> tant que le profil n'est pas terminé. Déjà terminé → destination (`next`, /fil).
 */
export default function BienvenuePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <OnboardingFrame>
      <Suspense fallback={<OnboardingFallback />}>
        <Onboarding searchParams={searchParams} />
      </Suspense>
    </OnboardingFrame>
  )
}

function OnboardingFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-24 -top-28 size-80 rounded-full bg-accent-soft blur-3xl sm:size-[26rem]" />
        <div className="absolute -bottom-36 -left-28 size-80 rounded-full bg-moral-soft blur-3xl" />
      </div>
      <div className="mx-auto w-full max-w-xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <LogoMark className="size-11 -rotate-6" />
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-accent-text">Dernière étape</p>
        <h1 className="mt-1 text-[2rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-ink">
          Bienvenue sur Entre-Deux
        </h1>
        <p className="mt-2 text-muted">
          Présente-toi en quelques mots : ça aide les autres à savoir à qui ils parlent. Tu pourras tout modifier plus tard
          dans tes paramètres.
        </p>
        <div className="mt-8 sm:rounded-[1.75rem] sm:border sm:border-line sm:bg-surface sm:p-8 sm:shadow-card">{children}</div>
        {/* Sortie possible sans accepter (ex. moins de 15 ans) : sinon la session reste ouverte sans issue. */}
        <form action="/auth/deconnexion" method="post" className="mt-6 flex justify-center">
          <Button type="submit" variant="ghost" size="sm" icon={LogOut}>
            Pas maintenant, me déconnecter
          </Button>
        </form>
      </div>
    </div>
  )
}

async function Onboarding({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next
  const next = safeNextPath(rawNext)
  const user = await requireUser(next === DEFAULT_AFTER_LOGIN ? '/bienvenue' : `/bienvenue?next=${encodeURIComponent(next)}`)

  const supabase = await createClient()
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('username, display_name, avatar_path, job_search, city, status, onboarded_at')
    .eq('id', user.id)
    .maybeSingle()
  if (error) throw error
  if (profile?.onboarded_at) redirect(next)

  return (
    <OnboardingForm
      next={next}
      seed={user.id}
      defaults={{
        username: profile && !PROVISIONAL_USERNAME.test(profile.username) ? profile.username : '',
        display_name: profile && profile.display_name !== PROVISIONAL_DISPLAY_NAME ? profile.display_name : '',
        avatar_path: profile?.avatar_path ?? null,
        job_search: profile?.job_search ?? '',
        city: profile?.city ?? '',
        status: profile?.status ?? '',
      }}
    />
  )
}

function OnboardingFallback() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement de ton profil…
      </p>
      <div className="flex items-center gap-4">
        <Skeleton className="size-24 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-40 rounded-full" />
        </div>
      </div>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-12 w-full rounded-field" />
        </div>
      ))}
      <Skeleton className="h-13 w-full rounded-full" />
    </div>
  )
}
