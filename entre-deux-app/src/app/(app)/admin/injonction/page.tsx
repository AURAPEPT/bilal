import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AdminFallback } from '@/components/admin/admin-fallback'
import { AdminHeader } from '@/components/admin/admin-header'
import { RemovalOrderForm } from '@/components/admin/removal-order-form'
import { Page } from '@/components/shell'
import { Card } from '@/components/ui'
import { requireModerator } from '@/lib/moderation/guard'
import { getQueueCounts } from '@/lib/moderation/queries'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function AdminRemovalOrderPage() {
  return (
    <Page width="wide">
      <Suspense fallback={<AdminFallback />}>
        <RemovalOrderContent />
      </Suspense>
    </Page>
  )
}

async function RemovalOrderContent() {
  const context = await requireModerator()
  const counts = await getQueueCounts(context)

  return (
    <>
      <AdminHeader
        title="Injonction de retrait"
        description="Contenu à caractère terroriste : règlement (UE) 2021/784. Le contenu doit être retiré dans l’heure qui suit la réception de l’injonction."
        counts={counts}
      />
      <div className="flex flex-col gap-6 pb-10">
        <Card variant="muted" className="text-[0.9375rem] leading-relaxed text-ink">
          <ol className="list-decimal space-y-1.5 pl-5">
            <li>Colle l’adresse du contenu et la référence de l’injonction, puis vérifie le contenu trouvé.</li>
            <li>
              « Retirer maintenant » : retrait immédiat, décision tracée, contenu et fichiers copiés dans les preuves
              (conservées 6 mois, prolongeables par le gel) puis fichiers supprimés.
            </li>
            <li>Informe sans tarder l’autorité émettrice du retrait et de son heure exacte, affichée après le retrait.</li>
            <li>
              Si l’injonction demande de ne pas informer la personne (sécurité publique), préviens l’éditeur : l’envoi de
              l’exposé des motifs est automatique aujourd’hui.
            </li>
          </ol>
        </Card>
        <RemovalOrderForm />
      </div>
    </>
  )
}
