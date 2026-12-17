/** Initiales d'un nom (2 au plus), comme initialsOf() du site. */
export function initialsOf(name: string): string {
  const letters = name
    .trim()
    .split(/[\s\-_.]+/)
    .map((part) => part.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .filter(Boolean)
    .slice(0, 2)
    .join('')
  return letters ? letters.toLocaleUpperCase('fr-FR') : '?'
}

/** Petit hachage déterministe (couleur des initiales). */
export function hashString(value: string): number {
  let h = 0
  for (const char of value) h = (h * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return h
}

/** Pastille de compteur : rien à 0, « 99+ » au-delà de 99. */
export function countLabel(count: number): string | undefined {
  if (!Number.isFinite(count) || count <= 0) return undefined
  return count > 99 ? '99+' : String(Math.floor(count))
}
