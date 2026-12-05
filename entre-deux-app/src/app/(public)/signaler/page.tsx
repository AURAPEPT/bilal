import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { Skeleton } from '@/components/ui'
import { createNoticeFormToken } from '@/lib/moderation/form-token'
import { getSiteUrl } from '@/lib/supabase/env'
import { EmergencyHelp } from './emergency-help'
import { NoticeForm } from './notice-form'

export const metadata: Metadata = {
  title: 'Signaler un contenu illicite',
  description:
    'Formulaire ouvert à toute personne, avec ou sans compte, pour signaler un contenu illicite publié sur Entre-Deux (article 16 du règlement sur les services numériques).',
}

export default function SignalerPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-accent-text">Signalement</p>
      <h1 className="mt-2 text-title font-extrabold text-ink">Signaler un contenu illicite</h1>
      <div className="mt-3 max-w-prose space-y-2 text-[0.9375rem] leading-relaxed text-muted">
        <p>
          Ce formulaire est ouvert à toute personne, avec ou sans compte. Il sert à nous signaler un contenu publié sur
          Entre-Deux que tu estimes illégal : une personne de l’équipe de modération l’examine, puis te répond si tu
          laisses ton e-mail.
        </p>
        <p>
          Tu as un compte ? Tu peux aussi utiliser le bouton « Signaler » directement sur le contenu (et les{' '}
          <Link href="/regles" className="link">
            règles de la communauté
          </Link>{' '}
          expliquent ce qui est interdit).
        </p>
      </div>

      <EmergencyHelp className="mt-6" />

      <section aria-labelledby="formulaire-titre" className="mt-8 rounded-card border border-line bg-surface p-4 shadow-card sm:p-6">
        <h2 id="formulaire-titre" className="mb-5 text-lg font-bold text-ink">
          Ton signalement
        </h2>
        <Suspense fallback={<FormFallback />}>
          <NoticeFormSection />
        </Suspense>
      </section>

      <section aria-labelledby="donnees-titre" className="mt-6 max-w-prose text-sm leading-relaxed text-muted">
        <h2 id="donnees-titre" className="font-bold text-ink">
          Tes données
        </h2>
        <p className="mt-1">
          Ton nom, ton e-mail et ton signalement servent uniquement à traiter ce signalement et à te répondre (accusé de
          réception, puis décision). Ils sont conservés 6 mois après la décision si le signalement est classé sans suite, 1
          an si une mesure est prise (plus longtemps en cas de procédure judiciaire), et ne sont pas communiqués à la
          personne signalée, sauf obligation légale. En savoir plus et exercer tes droits :{' '}
          <Link href="/confidentialite" className="link">
            politique de confidentialité
          </Link>
          .
        </p>
      </section>
    </div>
  )
}

/** Partie dynamique : jeton horodaté signé (délai minimal de remplissage), lu à chaque requête. */
async function NoticeFormSection() {
  await connection()
  return <NoticeForm token={createNoticeFormToken(Date.now())} siteUrl={getSiteUrl()} />
}

function FormFallback() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement du formulaire…
      </p>
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-32 w-full" />
      <noscript>
        <p className="text-sm text-ink">
          Le formulaire a besoin de JavaScript. Tu peux aussi nous écrire : l’adresse de contact figure dans les{' '}
          <a href="/mentions-legales" className="link">
            mentions légales
          </a>
          .
        </p>
      </noscript>
    </div>
  )
}
