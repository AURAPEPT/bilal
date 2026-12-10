import { PageHeader } from '@/components/shell'
import { TabsNav } from '@/components/ui'

/** En-tête commun du back-office (rendu seulement après la garde is_moderator). */
export function AdminHeader({
  title,
  description,
  counts,
}: {
  title: string
  description?: string
  counts?: { reports: number; notices: number }
}) {
  return (
    <PageHeader
      eyebrow="Modération"
      title={title}
      description={description}
      tabs={
        <TabsNav
          label="Sections de la modération"
          items={[
            { href: '/admin', label: 'Signalements', count: counts?.reports, exact: true },
            { href: '/admin/notices', label: 'Notices', count: counts?.notices },
            { href: '/admin/injonction', label: 'Injonction' },
            { href: '/admin/suspensions', label: 'Suspensions' },
            { href: '/admin/historique', label: 'Historique' },
          ]}
        />
      }
    />
  )
}
