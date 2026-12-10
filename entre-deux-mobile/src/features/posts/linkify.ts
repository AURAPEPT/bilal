/**
 * Découpe un texte de membre en morceaux « texte » et « lien https:// ». Logique recopiée de
 * src/components/post/rich-text.tsx du site (`splitLinks`, `safeHttpsUrl`) : ce fichier du site
 * est un composant React web, pas un module isomorphe synchronisable.
 *
 * Aucun HTML ni Markdown interprété : seules les adresses https:// deviennent des liens.
 * Propriétaire : MOBILE-FIL.
 */

const URL_RE = /https:\/\/[^\s<>"'`]+/gi
/** Ponctuation souvent collée à la fin d'un lien dans une phrase. */
const TRAILING_CHARS = new Set(['.', ',', ';', ':', '!', '?', '»', ')', ']', '}', "'", '"', '…'])

function count(text: string, char: string): number {
  return text.split(char).length - 1
}

/**
 * Retire la ponctuation finale caractère par caractère. Une « ) » est gardée tant qu'elle ferme
 * une « ( » du lien (liens Wikipédia). Le site retire tout le bloc final d'un coup, et coupe donc
 * « …_(économie)). » en « …_(économie » : différence signalée dans le rapport MOBILE-FIL.
 */
function trimTrailing(candidate: string): string {
  let end = candidate.length
  while (end > 0) {
    const char = candidate[end - 1]
    if (!TRAILING_CHARS.has(char)) break
    if (char === ')' && count(candidate.slice(0, end), ')') <= count(candidate.slice(0, end), '(')) break
    end -= 1
  }
  return candidate.slice(0, end)
}

export type TextPart = { type: 'text'; value: string } | { type: 'link'; href: string; label: string }

/** URL https valide (normalisée) ou null. Refuse tout autre schéma et les identifiants dans l'URL. */
export function safeHttpsUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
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
export function shortLinkLabel(label: string): string {
  const withoutScheme = label.replace(/^https:\/\//i, '').replace(/^www\./i, '')
  return withoutScheme.length > 48 ? `${withoutScheme.slice(0, 45)}…` : withoutScheme
}
