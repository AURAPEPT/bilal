import { Suspense } from 'react'
import type { Metadata } from 'next'
import { Ban, Flag, Scale } from 'lucide-react'
import { ReasonText } from '@/components/admin/reason-text'
import { ToComplete } from '@/components/legal/legal-document'
import { Page, PageHeader } from '@/components/shell'
import { Badge, Card, EmptyState, Skeleton, type BadgeTone } from '@/components/ui'
import { requireProfile } from '@/lib/auth'
import { describeSuspensionEnd, formatDateTimeFr, isPermanentSuspension } from '@/lib/moderation/dates'
import { dsaContactEmail } from '@/lib/moderation/emails'
import {
  MEMBER_ACTION_LABELS,
  REPORT_STATUS_LABELS,
  shortReference,
  TARGET_LABELS,
  type ModerationActionType,
  type ReportStatus,
} from '@/lib/moderation/labels'
import { getMyModeration, type MemberDecision, type MemberReport } from '@/lib/moderation/member'
import { ARCOM_COMPLAINT_URL } from '@/lib/moderation/statement'

export const metadata: Metadata = {
  title: 'Modération',
  robots: { index: false, follow: false },
}

const DESCRIPTION = 'Les décisions de modération qui te concernent et le suivi de tes signalements.'

export default function ModerationPage() {
  return (
    <Page>
      <PageHeader title="Modération" description={DESCRIPTION} />
      <Suspense fallback={<ModerationFallback />}>
        <ModerationContent />
      </Suspense>
    </Page>
  )
}

function ModerationFallback() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p className="sr-only" role="status">
        Chargement…
      </p>
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}

async function ModerationContent() {
  const { user, profile } = await requireProfile()
  const data = await getMyModeration(user.id, profile.suspended_until)
  const contactEmail = dsaContactEmail()

  return (
    <div className="flex flex-col gap-10 pb-10">
      {data.activeSuspensionUntil ? <SuspensionBanner until={data.activeSuspensionUntil} /> : null}

      <section aria-labelledby="decisions-titre" className="flex flex-col gap-3">
        <h2 id="decisions-titre" className="text-lg font-bold text-ink">
          Décisions qui te concernent
        </h2>
        {data.decisions.length === 0 ? (
          <EmptyState icon={Scale} tone="mint" size="sm" as="h3" title="Aucune décision" description="Aucune mesure n’a été prise sur ton compte ou tes contenus." />
        ) : (
          <ol className="flex flex-col gap-3">
            {data.decisions.map((decision) => (
              <li key={decision.id}>
                <DecisionItem decision={decision} contactEmail={contactEmail} />
              </li>
            ))}
          </ol>
        )}
        {data.decisionsTruncated ? <p className="text-sm text-muted">Seules les 50 décisions les plus récentes sont affichées.</p> : null}
        <ReexamHelp contactEmail={contactEmail} />
      </section>

      <section aria-labelledby="signalements-titre" className="flex flex-col gap-3">
        <h2 id="signalements-titre" className="text-lg font-bold text-ink">
          Mes signalements
        </h2>
        {data.reports.length === 0 ? (
          <EmptyState
            icon={Flag}
            tone="sky"
            size="sm"
            as="h3"
            title="Aucun signalement"
            description="Quand tu signales un contenu, tu suis ici son traitement. La personne signalée ne sait jamais qui l’a signalée."
          />
        ) : (
          <ol className="flex flex-col gap-3">
            {data.reports.map((report) => (
              <li key={report.id}>
                <ReportItem report={report} />
              </li>
            ))}
          </ol>
        )}
        {data.reportsTruncated ? <p className="text-sm text-muted">Seuls les 50 signalements les plus récents sont affichés.</p> : null}
      </section>
    </div>
  )
}

function SuspensionBanner({ until }: { until: string }) {
  return (
    <div role="status" className="flex gap-3 rounded-card border-2 border-danger bg-danger-soft p-4 text-[0.9375rem] text-ink">
      <Ban aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-danger" />
      <div className="space-y-1">
        <p className="font-bold">
          {isPermanentSuspension(until) ? 'Ton compte est suspendu définitivement.' : `Ton compte est suspendu ${describeSuspensionEnd(until)}.`}
        </p>
        <p>
          Tu peux toujours te connecter, lire les décisions ci-dessous, télécharger tes données ou supprimer ton compte, mais
          plus publier, commenter ni écrire. Le motif figure dans la décision.
        </p>
      </div>
    </div>
  )
}

const ACTION_TONES: Record<ModerationActionType, BadgeTone> = {
  content_removed: 'danger',
  account_suspended: 'danger',
  warning: 'warning',
  suspension_lifted: 'success',
  report_dismissed: 'neutral',
}

function DecisionItem({ decision, contactEmail }: { decision: MemberDecision; contactEmail: string | null }) {
  const reference = shortReference(decision.id)
  const restrictive = decision.action !== 'suspension_lifted'
  return (
    <Card as="article" id={`decision-${decision.id}`} aria-labelledby={`decision-${decision.id}-titre`} className="scroll-mt-24">
      <header className="flex flex-wrap items-center gap-2">
        <Badge tone={ACTION_TONES[decision.action]} variant="solid">
          {MEMBER_ACTION_LABELS[decision.action]}
        </Badge>
        <h3 id={`decision-${decision.id}-titre`} className="text-base font-bold text-ink">
          {TARGET_LABELS[decision.targetType]} · {formatDateTimeFr(decision.createdAt)}
        </h3>
      </header>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold text-muted">Référence</dt>
        <dd className="tabular-nums">{reference}</dd>
        {decision.action === 'account_suspended' && decision.suspendedUntil ? (
          <>
            <dt className="font-semibold text-muted">Suspension</dt>
            <dd>{describeSuspensionEnd(decision.suspendedUntil)}</dd>
          </>
        ) : null}
        {restrictive ? (
          <>
            <dt className="font-semibold text-muted">Catégorie</dt>
            <dd>
              <ReasonText reason={decision.reasonCategory} />
            </dd>
            <dt className="font-semibold text-muted">Fondement</dt>
            <dd className="break-words">
              {decision.groundType === 'illegal' ? 'Contenu illicite' : 'Règles d’Entre-Deux'} — {decision.groundReference}
            </dd>
          </>
        ) : null}
        <dt className="font-semibold text-muted">Outil automatisé</dt>
        <dd>{decision.automated ? 'oui' : 'non : décision prise par une personne'}</dd>
      </dl>
      <div className="mt-3 rounded-card bg-surface-2 p-3">
        <p className="text-sm font-semibold text-ink">Exposé des motifs</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-ink">{decision.statement}</p>
      </div>
      {restrictive ? (
        <p className="mt-3 text-sm text-ink">
          Tu n’es pas d’accord ?{' '}
          {contactEmail ? (
            <a
              href={`mailto:${contactEmail}?subject=${encodeURIComponent(`Demande de réexamen — décision ${reference}`)}`}
              className="link font-semibold"
            >
              Demander un réexamen
            </a>
          ) : (
            'Demande un réexamen (voir ci-dessous)'
          )}{' '}
          en indiquant la référence {reference}, dans les 6 mois.
        </p>
      ) : null}
    </Card>
  )
}

function ReexamHelp({ contactEmail }: { contactEmail: string | null }) {
  return (
    <Card variant="muted" as="aside" aria-labelledby="reexamen-titre" className="text-[0.9375rem] leading-relaxed text-ink">
      <h3 id="reexamen-titre" className="font-bold">
        Contester une décision
      </h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li>
          Réexamen gratuit, par une autre lecture humaine, pendant 6 mois après la décision : écris-nous à{' '}
          {contactEmail ? (
            <a href={`mailto:${contactEmail}`} className="link wrap-anywhere font-semibold">
              {contactEmail}
            </a>
          ) : (
            <ToComplete label="adresse du point de contact" />
          )}{' '}
          avec la référence de la décision et tes explications.
        </li>
        <li>Tu peux aussi saisir le tribunal compétent, à tout moment.</li>
        <li>
          Si tu estimes qu’Entre-Deux ne respecte pas le règlement sur les services numériques, tu peux déposer une plainte
          auprès de l’Arcom :{' '}
          <a href={ARCOM_COMPLAINT_URL} className="link break-all" rel="noopener noreferrer">
            {ARCOM_COMPLAINT_URL}
          </a>
          .
        </li>
      </ul>
    </Card>
  )
}

const STATUS_TONES: Record<ReportStatus, BadgeTone> = { open: 'warning', actioned: 'success', dismissed: 'neutral' }

function ReportItem({ report }: { report: MemberReport }) {
  return (
    <Card as="article" id={`signalement-${report.id}`} padding="sm" aria-labelledby={`signalement-${report.id}-titre`} className="scroll-mt-24">
      <header className="flex flex-wrap items-center gap-2">
        <Badge tone={STATUS_TONES[report.status]}>{REPORT_STATUS_LABELS[report.status]}</Badge>
        <h3 id={`signalement-${report.id}-titre`} className="text-[0.9375rem] font-bold text-ink">
          {TARGET_LABELS[report.targetType]} · <ReasonText reason={report.reason} />
        </h3>
      </header>
      <p className="mt-1 text-sm text-muted">
        Envoyé le {formatDateTimeFr(report.createdAt)}
        {report.resolvedAt ? ` · traité le ${formatDateTimeFr(report.resolvedAt)}` : ''}
      </p>
      {report.excerpt ? <p className="mt-2 line-clamp-2 break-words text-sm text-ink">« {report.excerpt} »</p> : null}
      {report.status === 'actioned' ? (
        <p className="mt-2 text-sm text-ink">Une mesure a été prise sur ce contenu. Merci pour ton signalement.</p>
      ) : report.status === 'dismissed' ? (
        <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">
          {report.resolutionNote ?? 'Après examen, aucune mesure n’a été prise.'}
        </p>
      ) : (
        <p className="mt-2 text-sm text-ink">Une personne de l’équipe de modération va l’examiner.</p>
      )}
    </Card>
  )
}
