import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Page, PageHeader } from '@/components/shell'
import { Skeleton } from '@/components/ui/skeleton'
import { NotificationList } from '@/components/notifications/notification-list'
import { requireProfile } from '@/lib/auth'
import { getNotifications } from '@/lib/profiles/notifications'

export const metadata: Metadata = { title: 'Notifications' }

/* Notifications (propriétaire : agent COMPTES). */
export default function NotificationsPage() {
  return (
    <Page>
      <PageHeader title="Notifications" />
      <Suspense fallback={<NotificationsFallback />}>
        <NotificationsContent />
      </Suspense>
    </Page>
  )
}

async function NotificationsContent() {
  const { user } = await requireProfile()
  const page = await getNotifications()
  return <NotificationList initial={page} userId={user.id} />
}

function NotificationsFallback() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 pt-2">
      <p className="sr-only" role="status">
        Chargement des notifications…
      </p>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="flex items-start gap-3 px-3 py-2">
          <Skeleton className="size-12 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </div>
  )
}
