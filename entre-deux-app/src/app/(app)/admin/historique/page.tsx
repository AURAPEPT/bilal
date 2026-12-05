import { Suspense } from 'react'
import type { Metadata } from 'next'
import { History } from 'lucide-react'
import { AdminFallback } from '@/components/admin/admin-fallback'
import { AdminHeader } from '@/components/admin/admin-header'
import { DecisionCard } from '@/components/admin/decision-card'
import { ReasonSelect } from '@/components/admin/reason-select'
import { Page } from '@/components/shell'
import { Button, EmptyState, Field, Select } from '@/components/ui'
import { Constants } from '@/lib/database.types'
import { requireModerator } from '@/lib/moderation/guard'
import { ACTION_LABELS, GROUND_LABELS, TARGET_LABELS } from '@/lib/moderation/labels'
import { getDecisionHistory, getQueueCounts, type HistoryFilters } from '@/lib/moderation/queries'

export const metadata: Metadata = { robots: { index: false, follow: false } }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const ACTIONS = Constants.public.Enums.moderation_action_type
const TARGETS = Constants.public.Enums.report_target
const REASONS = Constants.public.Enums.report_reason
const GROUNDS = Constants.public.Enums.moderation_ground_type
const ALL_F = { value: '', label: 'Toutes' }
const ALL_M = { value: '', label: 'Tous' }
const PERIODS = [
  { value: '', label: 'Depuis le début' },
  { value: '7', label: '7 derniers jours' },
  { value: '30', label: '30 derniers jours' },
  { value: '365', label: '12 derniers mois' },
]

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return allowed.find((item) => item === value)
}

function parseFilters(params: Record<string, string | string[] | undefined>): HistoryFilters {
  const days = Number(first(params.periode))
  const before = first(params.avant)
  return {
    action: pick(first(params.action), ACTIONS),
    targetType: pick(first(params.cible), TARGETS),
    reason: pick(first(params.motif), REASONS),
    ground: pick(first(params.fondement), GROUNDS),
    days: [7, 30, 365].includes(days) ? days : undefined,
    before: before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : undefined,
  }
}

function filtersQuery(filters: HistoryFilters, before: string | null): string {
  const query = new URLSearchParams()
  if (filters.action) query.set('action', filters.action)
  if (filters.targetType) query.set('cible', filters.targetType)
  if (filters.reason) query.set('motif', filters.reason)
  if (filters.ground) query.set('fondement', filters.ground)
  if (filters.days) query.set('periode', String(filters.days))
  if (before) query.set('avant', before)
  const text = query.toString()
  return text ? `?${text}` : ''
}

export default function AdminHistoryPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Page width="wide">
      <Suspense fallback={<AdminFallback />}>
        <HistoryContent searchParams={searchParams} />
      </Suspense>
    </Page>
  )
}

async function HistoryContent({ searchParams }: { searchParams: SearchParams }) {
  const context = await requireModerator()
  const filters = parseFilters(await searchParams)
  const [{ decisions, nextBefore, media }, counts] = await Promise.all([getDecisionHistory(context, filters), getQueueCounts(context)])

  return (
    <>
      <AdminHeader
        title="Historique des décisions"
        description="Journal en ajout seul : chaque décision, son fondement et son exposé des motifs. Seul le gel se modifie."
        counts={counts}
      />

      <form method="get" className="mb-6 grid gap-3 rounded-card border border-line p-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Décision">
          <Select name="action" defaultValue={filters.action ?? ''} options={[ALL_F, ...ACTIONS.map((value) => ({ value, label: ACTION_LABELS[value] }))]} />
        </Field>
        <Field label="Contenu">
          <Select name="cible" defaultValue={filters.targetType ?? ''} options={[ALL_M, ...TARGETS.map((value) => ({ value, label: TARGET_LABELS[value] }))]} />
        </Field>
        <Field label="Catégorie">
          <ReasonSelect name="motif" defaultValue={filters.reason ?? ''} allLabel="Toutes" />
        </Field>
        <Field label="Fondement">
          <Select name="fondement" defaultValue={filters.ground ?? ''} options={[ALL_M, ...GROUNDS.map((value) => ({ value, label: GROUND_LABELS[value] }))]} />
        </Field>
        <Field label="Période">
          <Select name="periode" defaultValue={filters.days ? String(filters.days) : ''} options={PERIODS} />
        </Field>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="secondary">
            Filtrer
          </Button>
          <Button href="/admin/historique" variant="ghost">
            Réinitialiser
          </Button>
        </div>
      </form>

      {decisions.length === 0 ? (
        <EmptyState icon={History} tone="lilac" title="Aucune décision" description="Aucune décision ne correspond à ces filtres." />
      ) : (
        <ol className="flex flex-col gap-4">
          {decisions.map((decision) => (
            <li key={decision.id}>
              <DecisionCard decision={decision} media={media} />
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap gap-2 py-8">
        {filters.before ? (
          <Button href={`/admin/historique${filtersQuery(filters, null)}`} variant="ghost">
            Revenir aux plus récentes
          </Button>
        ) : null}
        {nextBefore ? (
          <Button href={`/admin/historique${filtersQuery(filters, nextBefore)}`} variant="secondary">
            Décisions plus anciennes
          </Button>
        ) : null}
      </div>
    </>
  )
}
