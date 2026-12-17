import { AdminFallback } from '@/components/admin/admin-fallback'
import { Page } from '@/components/shell'

export default function AdminLoading() {
  return (
    <Page width="wide">
      <AdminFallback />
    </Page>
  )
}
