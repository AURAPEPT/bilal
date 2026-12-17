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
const TRAILING_CHARS = new Set(['.', ',', ';', ':', '!', '?', '»', ')', ']', '}', "'", '"', '…'])

function count(text: string, char: string): number {
  return text.split(char).length - 1
}

/**
 * Retire la ponctuation finale caractère par caractère. Une « ) » est gardée tant qu'elle ferme
 * une « ( » du lien (liens Wikipédia) : « …_(économie)). » donne « …_(économie) ».
 * Même logique que src/features/posts/linkify.ts de l'appli iPhone.
 */
export function trimTrailing(candidate: string): string {
  let end = candidate.length
  while (end > 0) {
    const char = candidate[end - 1]
    if (!TRAILING_CHARS.has(char)) break
    const head = candidate.slice(0, end)
    if (char === ')' && count(head, ')') <= count(head, '(')) break
    end -= 1
  }
  return candidate.slice(0, end)
}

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
    const candidate = trimTrailing(match[0])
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
