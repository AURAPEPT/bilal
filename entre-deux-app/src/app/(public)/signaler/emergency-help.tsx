import { Siren } from 'lucide-react'
import { PHAROS_URL } from '@/lib/moderation/statement'

/*
 * Encadré « urgences » de /signaler (texte de docs/CONFORMITE.md D3). Numéros et adresse PHAROS
 * vérifiés par l'agent JURIDIQUE (sources officielles) ; aucun autre lien externe.
 */

function Tel({ number, label }: { number: string; label?: string }) {
  return (
    <a href={`tel:${number}`} className="link font-bold tabular-nums" aria-label={label ?? `Appeler le ${number}`}>
      {number}
    </a>
  )
}

export function EmergencyHelp({ className }: { className?: string }) {
  return (
    <aside
      aria-labelledby="urgences-titre"
      className={`rounded-card border-2 border-danger bg-danger-soft p-4 sm:p-5 ${className ?? ''}`}
    >
      <h2 id="urgences-titre" className="flex items-center gap-2 text-base font-bold text-ink">
        <Siren aria-hidden="true" className="size-5 shrink-0 text-danger" />
        Danger immédiat ?
      </h2>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink">
        Danger immédiat : <Tel number="17" /> ou <Tel number="112" /> (SMS :{' '}
        <a href="sms:114" className="link font-bold tabular-nums" aria-label="Envoyer un SMS au 114">
          114
        </a>
        ). Tu peux aussi signaler à{' '}
        <a href={PHAROS_URL} className="link font-semibold" rel="noopener noreferrer">
          PHAROS
        </a>
        . Harcèlement : <Tel number="3018" />. Enfant en danger : <Tel number="119" />.
      </p>
      <p className="mt-2 text-sm text-muted">Ce formulaire n’est pas un service d’urgence.</p>
    </aside>
  )
}
