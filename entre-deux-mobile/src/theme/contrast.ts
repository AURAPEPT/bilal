/**
 * Rapport de contraste WCAG 2.x entre deux couleurs (`#rrggbb` ou `rgba(r, g, b, a)`).
 * Une couleur translucide est d'abord composée sur `background`.
 * Formule : https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio
 */
type Rgb = [number, number, number]

function parse(color: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (hex) {
    const value = Number.parseInt(hex[1], 16)
    return { rgb: [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff], alpha: 1 }
  }
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(color)
  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    }
  }
  throw new Error(`Couleur non reconnue : ${color}`)
}

function composite(color: string, background: string): Rgb {
  const { rgb, alpha } = parse(color)
  if (alpha >= 1) return rgb
  const base = composite(background, '#000000')
  return [0, 1, 2].map((i) => Math.round(rgb[i] * alpha + base[i] * (1 - alpha))) as Rgb
}

function luminance([r, g, b]: Rgb): number {
  const channel = (value: number) => {
    const c = value / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(foreground: string, background: string): number {
  const bg = composite(background, '#000000')
  const fg = composite(foreground, background)
  const [lighter, darker] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}
