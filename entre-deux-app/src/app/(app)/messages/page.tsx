import { Suspense } from 'react'
import type { Metadata } from 'next'
import { MessagesPlaceholder } from '@/components/messages/messages-placeholder'
import { requireProfile } from '@/lib/auth'

export const metadata: Metadata = { title: 'Messages' }

/** /messages : la liste est dans le layout ; ici, le volet droit (grand écran) sans conversation. */
export default function MessagesPage() {
  return (
    <Suspense fallback={<MessagesPlaceholder />}>
      <MessagesHome />
    </Suspense>
  )
}

async function MessagesHome() {
  await requireProfile()
  return <MessagesPlaceholder />
}
