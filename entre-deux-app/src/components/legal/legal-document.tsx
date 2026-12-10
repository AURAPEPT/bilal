/*
 * Mise en page des documents légaux (agent JURIDIQUE) : mentions légales, CGU, confidentialité,
 * cookies, règles de la communauté. Composants serveur, sans état, sans dangerouslySetInnerHTML.
 *
 * Les valeurs issues de src/config/site.ts qui valent encore « À_COMPLÉTER » sont remplacées par
 * un encadré visible « Information à compléter par l'éditeur avant publication ».
 */
import type { ReactNode } from 'react'
import Link from 'next/link'
import { Info, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { getMissingSiteFields, isToComplete } from '@/config/site'

export const TO_COMPLETE_MESSAGE = 'Information à compléter par l’éditeur avant publication'

export type TocEntry = { id: string; title: string }

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const

/** « 2026-12-04 » → « 4 décembre 2026 » (sans Date : rendu identique partout). */
export function formatLegalDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const monthName = MONTHS[(month ?? 1) - 1] ?? ''
  return `${day === 1 ? '1er' : day} ${monthName} ${year}`
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export type LegalPageProps = {
  /** Sur-titre (ex. « Informations légales »). */
  eyebrow: string
  title: string
  /** Chapeau : une ou deux phrases qui disent à quoi sert la page. */
  lead?: ReactNode
  /** Date de dernière mise à jour, au format AAAA-MM-JJ. */
  updated: string
  /** Sommaire (ancres des sections). */
  toc: readonly TocEntry[]
  /** Affiche l'alerte globale si des champs de src/config/site.ts sont encore à compléter. */
  siteNotice?: boolean
  children: ReactNode
}

export function LegalPage({ eyebrow, title, lead, updated, toc, siteNotice = true, children }: LegalPageProps) {
  const missing = siteNotice ? getMissingSiteFields() : []
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 md:py-14">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-accent-text">{eyebrow}</p>
        <h1 className="mt-2 text-[2rem] leading-[1.08] font-extrabold tracking-[-0.025em] text-ink md:text-[2.5rem]">
          {title}
        </h1>
        {lead ? <p className="mt-3 max-w-prose text-lg leading-relaxed text-muted">{lead}</p> : null}
        <p className="mt-3 text-sm text-muted">
          Dernière mise à jour&nbsp;: <time dateTime={updated}>{formatLegalDate(updated)}</time>
        </p>
      </header>

      {missing.length > 0 ? (
        <div
          role="note"
          className="mt-6 flex gap-3 rounded-card border-2 border-warning bg-warning-soft p-4 text-ink sm:p-5"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="min-w-0 text-[0.9375rem] leading-relaxed">
            <p className="font-bold">{TO_COMPLETE_MESSAGE}</p>
            <p className="mt-1">
              {missing.length === 1
                ? '1 information obligatoire manque encore'
                : `${missing.length} informations obligatoires manquent encore`}{' '}
              (identité de l’éditeur, contacts, hébergement…). Elles sont signalées ci-dessous et se
              renseignent dans <code className="font-mono text-sm">src/config/site.ts</code>. Ne mettez pas le
              service en ligne avant.
            </p>
          </div>
        </div>
      ) : null}

      {toc.length > 0 ? <TableOfContents entries={toc} /> : null}

      <div className="mt-10 space-y-12">{children}</div>
    </div>
  )
}

function TableOfContents({ entries }: { entries: readonly TocEntry[] }) {
  return (
    <nav aria-labelledby="sommaire-titre" className="mt-8 rounded-card bg-surface-2 p-5 sm:p-6">
      <h2 id="sommaire-titre" className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
        Sommaire
      </h2>
      <ol className="mt-2 grid gap-x-6 sm:grid-cols-2">
        {entries.map((entry, index) => (
          <li key={entry.id}>
            <a
              href={`#${entry.id}`}
              className="flex min-h-11 items-center gap-2 py-1 text-[0.9375rem] font-semibold text-ink underline-offset-4 hover:text-accent-text hover:underline"
            >
              <span aria-hidden="true" className="w-6 shrink-0 text-muted tabular-nums">
                {index + 1}.
              </span>
              <span>{entry.title}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/* -------------------------------------------------------------------------- */
/* Sections et texte                                                          */
/* -------------------------------------------------------------------------- */

/** Section numérotée : le titre et le numéro viennent du sommaire (une seule source). */
export function LegalSection({ toc, id, children }: { toc: readonly TocEntry[]; id: string; children: ReactNode }) {
  const index = toc.findIndex((entry) => entry.id === id)
  const title = index >= 0 ? toc[index].title : id
  return (
    <section id={id} aria-labelledby={`${id}-titre`} className="scroll-mt-24">
      <h2 id={`${id}-titre`} className="text-title text-ink">
        {index >= 0 ? <span className="text-accent-text">{index + 1}.&nbsp;</span> : null}
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-base leading-relaxed text-ink">{children}</div>
    </section>
  )
}

export function LegalSubsection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-3 pt-2">
      <h3 className="text-lg leading-snug font-bold text-ink">{title}</h3>
      {children}
    </div>
  )
}

export function Bullets({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn('list-disc space-y-2 pl-6 marker:text-muted', className)}>{children}</ul>
}

export function Steps({ children, className }: { children: ReactNode; className?: string }) {
  return <ol className={cn('list-decimal space-y-2 pl-6 marker:font-bold marker:text-muted', className)}>{children}</ol>
}

/** Lien vers une source officielle ou un site externe. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="link break-words" rel="noopener noreferrer">
      {children}
    </a>
  )
}

/** Lien interne (autre page du site ou ancre). */
export function InternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="link">
      {children}
    </Link>
  )
}

/** Encart d'information ou d'attention. */
export function Callout({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warning'
  title?: ReactNode
  children: ReactNode
}) {
  const Icon = tone === 'warning' ? TriangleAlert : Info
  return (
    <div
      role="note"
      className={cn(
        'flex gap-3 rounded-card p-4 sm:p-5',
        tone === 'warning' ? 'border-2 border-warning bg-warning-soft' : 'bg-surface-2',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-5 shrink-0', tone === 'warning' ? 'text-warning' : 'text-accent-text')}
      />
      <div className="min-w-0 space-y-2 text-[0.9375rem] leading-relaxed text-ink">
        {title ? <p className="font-bold">{title}</p> : null}
        {children}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Valeurs issues de src/config/site.ts                                       */
/* -------------------------------------------------------------------------- */

/** Encadré affiché à la place d'une valeur encore « À_COMPLÉTER ». */
export function ToComplete({ label, block = false }: { label?: string; block?: boolean }) {
  const Tag = block ? 'div' : 'span'
  return (
    <Tag
      role="note"
      className={cn(
        'gap-1.5 rounded-lg border-2 border-warning bg-warning-soft px-2 py-0.5 text-[0.9375rem] font-semibold text-ink',
        block ? 'flex items-start' : 'mx-0.5 inline-flex items-baseline',
      )}
    >
      <TriangleAlert aria-hidden="true" className="size-4 shrink-0 translate-y-0.5 text-warning" />
      <span>
        {TO_COMPLETE_MESSAGE}
        {label ? <span className="font-normal"> ({label})</span> : null}
      </span>
    </Tag>
  )
}

/** Affiche une valeur de configuration, ou l'encadré « à compléter ». */
export function SiteValue({ value, label, block = false }: { value: string; label?: string; block?: boolean }) {
  if (isToComplete(value)) return <ToComplete label={label} block={block} />
  return <>{value}</>
}

/** Adresse e-mail cliquable, ou l'encadré « à compléter ». */
export function SiteEmail({ email, label, block = false }: { email: string; label?: string; block?: boolean }) {
  if (isToComplete(email)) return <ToComplete label={label} block={block} />
  return (
    <a href={`mailto:${email}`} className="link wrap-anywhere">
      {email}
    </a>
  )
}

/** Lien web issu de la configuration (https uniquement), ou l'encadré « à compléter ». */
export function SiteUrl({ url, label, block = false }: { url: string; label?: string; block?: boolean }) {
  if (isToComplete(url)) return <ToComplete label={label} block={block} />
  if (!url.startsWith('https://')) return <>{url}</>
  return (
    <a href={url} className="link break-all" rel="noopener noreferrer">
      {url}
    </a>
  )
}

/** Liste « intitulé : valeur » (mentions légales, contacts). */
export function FactList({ items }: { items: readonly { term: ReactNode; value: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line overflow-hidden rounded-card border border-line">
      {items.map((item, index) => (
        <div key={index} className="grid gap-1 px-4 py-3 sm:grid-cols-[13rem_1fr] sm:gap-4 sm:px-5">
          <dt className="text-sm font-semibold text-muted">{item.term}</dt>
          <dd className="min-w-0 text-[0.9375rem] break-words text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Tableau lisible sur mobile (défilement horizontal accessible au clavier). */
export function DataTable({
  caption,
  headers,
  rows,
}: {
  caption: string
  headers: readonly string[]
  rows: readonly (readonly ReactNode[])[]
}) {
  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      className="overflow-x-auto rounded-card border border-line"
    >
      <table className="w-full min-w-[36rem] border-collapse text-left text-[0.9375rem]">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-surface-2">
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className="px-4 py-3 text-sm font-bold text-ink">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="align-top">
              {row.map((cell, cellIndex) =>
                cellIndex === 0 ? (
                  <th key={cellIndex} scope="row" className="px-4 py-3 font-semibold text-ink">
                    {cell}
                  </th>
                ) : (
                  <td key={cellIndex} className="px-4 py-3 text-ink">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
