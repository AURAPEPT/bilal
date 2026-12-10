import { describe, expect, it } from '@jest/globals'
import { contrastRatio } from '../contrast'
import { resolveThemeName } from '../ThemeProvider'
import { brand, colors, stickerTones, type ColorTokens, type StickerColor, type ThemeName } from '../tokens'

const THEMES: ThemeName[] = ['dark', 'light']
const STICKERS: StickerColor[] = ['sun', 'mint', 'sky', 'lilac', 'rose', 'tangerine']

/** Paires texte / fond utilisées par le kit : WCAG AA texte normal (4,5:1). */
const TEXT_PAIRS: [keyof ColorTokens, keyof ColorTokens][] = [
  ['ink', 'bg'],
  ['ink', 'surface'],
  ['ink', 'surface2'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['accentText', 'bg'],
  ['accentText', 'surface'],
  ['accentInk', 'accent'],
  ['dangerInk', 'danger'],
  ['danger', 'bg'],
  ['danger', 'dangerSoft'],
  ['success', 'bg'],
  ['warning', 'bg'],
]

/**
 * Éléments graphiques (bordures de champ, icônes) : 3:1 (WCAG 1.4.11).
 * Le corail vif (`accent`) n'atteint que 2,9:1 sur le crème : il sert de FOND (avec `accentInk`,
 * vérifié ci-dessus), jamais de texte ni d'icône sur le fond ; ceux-ci prennent `accentText`.
 */
const UI_PAIRS: [keyof ColorTokens, keyof ColorTokens][] = [
  ['lineStrong', 'bg'],
  ['lineStrong', 'surface'],
  ['accentText', 'bg'],
  ['warning', 'warningSoft'],
]

describe.each(THEMES)('contrastes du thème %s', (theme) => {
  const c = colors[theme]

  it.each(TEXT_PAIRS)('%s sur %s ≥ 4,5:1', (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5)
  })

  it.each(UI_PAIRS)('%s sur %s ≥ 3:1', (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(3)
  })

  it.each(STICKERS)('badge %s : encre sur fond doux ≥ 4,5:1', (color) => {
    const tones = stickerTones(c, color)
    expect(contrastRatio(tones.ink, tones.soft)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('stickers', () => {
  it.each(STICKERS)('encre indigo sur %s vif ≥ 7:1', (color) => {
    expect(contrastRatio(brand.stickerInk, brand[color])).toBeGreaterThanOrEqual(7)
  })
})

describe('contrastRatio', () => {
  it('noir sur blanc = 21:1, couleur sur elle-même = 1:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1)
    expect(contrastRatio('#ff5a46', '#ff5a46')).toBeCloseTo(1, 5)
  })
})

describe('resolveThemeName', () => {
  it('Auto suit l’iPhone, sombre par défaut si inconnu', () => {
    expect(resolveThemeName('auto', 'light')).toBe('light')
    expect(resolveThemeName('auto', 'dark')).toBe('dark')
    expect(resolveThemeName('auto', null)).toBe('dark')
    expect(resolveThemeName('dark', 'light')).toBe('dark')
    expect(resolveThemeName('light', 'dark')).toBe('light')
  })
})
