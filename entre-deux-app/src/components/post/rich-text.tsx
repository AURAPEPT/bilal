import { Fragment } from 'react'
import { cn } from '@/lib/cn'

/*
 * Texte de membre affiché en toute sécurité (posts, commentaires, offres) :
 * - aucun HTML interprété (React échappe tout, jamais de dangerouslySetInnerHTML) ;
 * - retours à la ligne préservés ;
 * - seules les URL https:// deviennent des liens (nouvel onglet, rel ugc/nofollow).
 * Utilisable côté serveur et client.
 */

const URL_RE = /https:\/\/[^\s<>"'`]+/gi
/** Ponctuation souvent collée à la fin d'un lien dans une phrase. */
const TRAILING_RE = /[.,;:!?»)\]}'"…]+$/

type Part = { type: 'text'; value: string } | { type: 'link'; href: string; label: string }

/** URL https valide (et normalisée) ou null. Refuse tout autre schéma. */
export function safeHttpsUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function splitLinks(text: string): Part[] {
  const parts: Part[] = []
  let last = 0
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0
    let candidate = match[0]
    // Garde les parenthèses équilibrées (ex. liens Wikipédia), retire la ponctuation finale.
    const trailing = candidate.match(TRAILING_RE)?.[0] ?? ''
    if (trailing) {
      const opens = (candidate.match(/\(/g) ?? []).length
      const closes = (candidate.match(/\)/g) ?? []).length
      if (!(trailing === ')' && opens >= closes)) candidate = candidate.slice(0, candidate.length - trailing.length)
    }
    const href = safeHttpsUrl(candidate)
    if (!href) continue
    if (start > last) parts.push({ type: 'text', value: text.slice(last, start) })
    parts.push({ type: 'link', href, label: candidate })
    last = start + candidate.length
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) })
  return parts
}

/** Libellé court d'un lien : domaine + début du chemin. */
function shortLabel(label: string): string {
  const withoutScheme = label.replace(/^https:\/\//i, '').replace(/^www\./i, '')
  return withoutScheme.length > 48 ? `${withoutScheme.slice(0, 45)}…` : withoutScheme
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const parts = splitLinks(text)
  return (
    <p className={cn('whitespace-pre-wrap break-words [overflow-wrap:anywhere]', className)}>
      {parts.map((part, index) =>
        part.type === 'text' ? (
          <Fragment key={index}>{part.value}</Fragment>
        ) : (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="link"
            title={part.href}
          >
            {shortLabel(part.label)}
            <span className="sr-only"> (lien externe, nouvel onglet)</span>
          </a>
        ),
      )}
    </p>
  )
}
