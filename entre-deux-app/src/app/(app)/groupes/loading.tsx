import { GroupsSkeleton } from '@/components/communities/community-skeletons'
import { Page, PageHeader } from '@/components/shell'

export default function GroupesLoading() {
  return (
    <Page width="wide">
      <PageHeader title="Groupes" description="Retrouve des gens qui cherchent la même chose que toi." />
      <GroupsSkeleton />
    </Page>
  )
}
