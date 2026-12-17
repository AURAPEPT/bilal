import Form from 'next/form'
import { MapPin, Search } from 'lucide-react'
import { Button, Chip, CONTRACT_LABELS, Field, Input } from '@/components/ui'
import { Constants } from '@/lib/database.types'
import type { OfferFilters } from '@/lib/offers/types'

/** Adresse de /taff avec ces filtres (paramètres en français, partageables). */
export function taffHref(filters: OfferFilters): string {
  const params = new URLSearchParams()
  if (filters.contract) params.set('contrat', filters.contract)
  if (filters.q) params.set('q', filters.q)
  if (filters.city) params.set('ville', filters.city)
  if (filters.sort === 'expiration') params.set('tri', 'expiration')
  const query = params.toString()
  return query ? `/taff?${query}` : '/taff'
}

/** Filtres des bons plans : recherche (poste, ville), contrat, tri. Fonctionne sans JS. */
export function OfferFiltersBar({ filters }: { filters: OfferFilters }) {
  return (
    <div className="flex flex-col gap-3">
      <Form action="/taff" scroll={false} className="flex flex-col gap-2 sm:flex-row sm:items-end" role="search" aria-label="Rechercher un bon plan">
        {filters.contract ? <input type="hidden" name="contrat" value={filters.contract} /> : null}
        {filters.sort === 'expiration' ? <input type="hidden" name="tri" value="expiration" /> : null}
        <Field label="Poste ou entreprise" hideLabel className="flex-1">
          <Input name="q" type="search" icon={Search} pill defaultValue={filters.q ?? ''} maxLength={60} placeholder="Poste ou entreprise (ex. cariste)" enterKeyHint="search" />
        </Field>
        <Field label="Ville" hideLabel className="sm:w-56">
          <Input name="ville" type="search" icon={MapPin} pill defaultValue={filters.city ?? ''} maxLength={50} placeholder="Ville (ex. Lyon)" autoComplete="address-level2" enterKeyHint="search" />
        </Field>
        <Button type="submit" variant="secondary" icon={Search}>
          Rechercher
        </Button>
      </Form>

      <nav aria-label="Type de contrat" className="-mx-4 overflow-x-auto px-4 scrollbar-none md:mx-0 md:px-0">
        <ul className="flex gap-2 pb-1">
          <li>
            <Chip href={taffHref({ ...filters, contract: undefined })} selected={!filters.contract} scroll={false}>
              Tous les contrats
            </Chip>
          </li>
          {Constants.public.Enums.contract_type.map((contract) => (
            <li key={contract}>
              <Chip
                href={taffHref({ ...filters, contract })}
                selected={filters.contract === contract}
                tone={contract}
                scroll={false}
              >
                {CONTRACT_LABELS[contract]}
              </Chip>
            </li>
          ))}
        </ul>
      </nav>

      <nav aria-label="Ordre des offres" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-muted">Trier :</span>
        <Chip href={taffHref({ ...filters, sort: 'recent' })} selected={filters.sort !== 'expiration'} scroll={false}>
          Plus récentes
        </Chip>
        <Chip href={taffHref({ ...filters, sort: 'expiration' })} selected={filters.sort === 'expiration'} scroll={false}>
          Expirent bientôt
        </Chip>
      </nav>
    </div>
  )
}
