/**
 * Tokens de design d'Entre-Deux pour l'appli.
 *
 * Valeurs reprises À L'IDENTIQUE de ../entre-deux-app/src/app/globals.css (source de vérité
 * visuelle, doc : docs/DESIGN.md du site). Si le site change une couleur, la changer ici aussi :
 * src/theme/__tests__/tokens.test.ts vérifie les contrastes des paires principales.
 *
 * Les composants n'utilisent que ces tokens (via `useTheme()`), jamais une couleur en dur.
 */
import type { ContractType, PostCategory } from '@/shared/labels'

export type ThemeName = 'dark' | 'light'

/** Couleurs sémantiques d'un thème (mêmes noms que les variables CSS du site, en camelCase). */
export type ColorTokens = {
  bg: string
  surface: string
  surface2: string
  surface3: string
  line: string
  lineStrong: string
  ink: string
  muted: string
  overlay: string
  accent: string
  accentHover: string
  accentInk: string
  accentSoft: string
  accentText: string
  danger: string
  dangerHover: string
  dangerInk: string
  dangerSoft: string
  success: string
  successSoft: string
  warning: string
  warningSoft: string
  ring: string
  stickerShadow: string
  sunSoft: string
  sunInk: string
  mintSoft: string
  mintInk: string
  skySoft: string
  skyInk: string
  lilacSoft: string
  lilacInk: string
  roseSoft: string
  roseInk: string
  tangerineSoft: string
  tangerineInk: string
}

/** Couleurs vives des stickers, identiques dans les deux thèmes (`:root` du site). */
export const brand = {
  coral: '#ff5a46',
  night: '#0e0d22',
  cream: '#fbf7f0',
  sun: '#ffd84d',
  mint: '#5ee6b0',
  sky: '#86cdff',
  lilac: '#bfaeff',
  rose: '#ffa6c9',
  tangerine: '#ffaa5c',
  /** Texte posé sur un sticker vif (≥ 8:1 sur toutes les couleurs vives). */
  stickerInk: '#1d1b4b',
} as const

export const colors: Record<ThemeName, ColorTokens> = {
  dark: {
    bg: '#0e0d22',
    surface: '#17163a',
    surface2: '#211f4b',
    surface3: '#2b2859',
    line: '#2f2c60',
    lineStrong: '#736dae',
    ink: '#f6f2ea',
    muted: '#b4b0d8',
    overlay: 'rgba(6, 5, 20, 0.72)',
    accent: '#ff5a46',
    accentHover: '#ff7360',
    accentInk: '#1a1033',
    accentSoft: '#3c213c',
    accentText: '#ff8b7a',
    danger: '#ff6b81',
    dangerHover: '#ff8395',
    dangerInk: '#1a1033',
    dangerSoft: '#3c2445',
    success: '#4fe3a6',
    successSoft: '#1d3a48',
    warning: '#ffd84d',
    warningSoft: '#3c353d',
    ring: '#ffd84d',
    stickerShadow: 'rgba(0, 0, 0, 0.6)',
    sunSoft: '#3c353d',
    sunInk: '#ffd84d',
    mintSoft: '#22374d',
    mintInk: '#5ee6b0',
    skySoft: '#29335a',
    skyInk: '#86cdff',
    lilacSoft: '#322e5a',
    lilacInk: '#bfaeff',
    roseSoft: '#3c2d51',
    roseInk: '#ffa6c9',
    tangerineSoft: '#3c2e3f',
    tangerineInk: '#ffaa5c',
  },
  light: {
    bg: '#fbf7f0',
    surface: '#ffffff',
    surface2: '#f3eee5',
    surface3: '#e9e2d5',
    line: '#e6dece',
    lineStrong: '#8a84ae',
    ink: '#1d1b4b',
    muted: '#57547c',
    overlay: 'rgba(29, 27, 75, 0.45)',
    accent: '#ff5a46',
    accentHover: '#ff6e5c',
    accentInk: '#1d1b4b',
    accentSoft: '#ffe8e5',
    accentText: '#b42c1a',
    danger: '#b8193a',
    dangerHover: '#a0132f',
    dangerInk: '#ffffff',
    dangerSoft: '#f6e3e7',
    success: '#0d7148',
    successSoft: '#dcf5ea',
    warning: '#7a5200',
    warningSoft: '#fff3c6',
    ring: '#1d1b4b',
    stickerShadow: '#1d1b4b',
    sunSoft: '#fff3c6',
    sunInk: '#6b4e00',
    mintSoft: '#cbf7e6',
    mintInk: '#0b6a45',
    skySoft: '#d8efff',
    skyInk: '#0a5689',
    lilacSoft: '#ebe5ff',
    lilacInk: '#5136b8',
    roseSoft: '#ffe3ee',
    roseInk: '#9c1d55',
    tangerineSoft: '#ffe4cb',
    tangerineInk: '#934000',
  },
}

/** Familles de couleurs « sticker ». */
export type StickerColor = 'sun' | 'mint' | 'sky' | 'lilac' | 'rose' | 'tangerine'

/** Catégorie de post → couleur (globals.css : --color-tip = sun, etc.). */
export const CATEGORY_COLOR: Record<PostCategory, StickerColor> = {
  tip: 'sun',
  discut: 'sky',
  sortie: 'mint',
  moral: 'rose',
}

/** Type de contrat → couleur (globals.css : --color-interim = tangerine, etc.). */
export const CONTRACT_COLOR: Record<ContractType, StickerColor> = {
  interim: 'tangerine',
  cdd: 'lilac',
  cdi: 'mint',
  alternance: 'sky',
  saisonnier: 'sun',
}

/** Trois teintes d'une couleur sticker : vive (fond de sticker), douce (fond de badge), encre (texte sur douce). */
export function stickerTones(theme: ColorTokens, color: StickerColor): { vivid: string; soft: string; ink: string } {
  return { vivid: brand[color], soft: theme[`${color}Soft`], ink: theme[`${color}Ink`] }
}

/** Rayons (globals.css : --radius-field 0.875rem, --radius-card 1.5rem, --radius-sticker 0.625rem). */
export const radii = {
  field: 14,
  card: 24,
  sticker: 10,
  /** Panneaux du bas (feuilles). */
  sheet: 28,
  pill: 999,
} as const

/** Avatar « squircle » : rayon = 35 % du côté (classe `.squircle` du site). */
export function squircleRadius(size: number): number {
  return Math.round(size * 0.35)
}

/** Grille de 4 points (DESIGN.md §5 : 8 entre éléments liés, 12–16 dans une carte, 24–32 entre sections). */
export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
} as const

/** Taille minimale d'une cible tactile (44 × 44 points). */
export const MIN_TOUCH = 44

/**
 * Ombres (React Native nouvelle architecture : `boxShadow` accepte la syntaxe CSS).
 * Reprises de --elev-card, --elev-pop, --glow et --shadow-sticker du site.
 */
export const shadows: Record<ThemeName, { card: string; pop: string; glow: string; sticker: string; stickerSm: string }> = {
  dark: {
    card: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.04), 0 16px 40px -24px rgba(0, 0, 0, 0.7)',
    pop: `0 0 0 1px ${colors.dark.line}, 0 24px 64px -16px rgba(0, 0, 0, 0.75)`,
    glow: '0 10px 28px -8px rgba(255, 90, 70, 0.55)',
    sticker: `3px 3px 0 0 ${colors.dark.stickerShadow}`,
    stickerSm: `2px 2px 0 0 ${colors.dark.stickerShadow}`,
  },
  light: {
    card: '0 1px 2px rgba(29, 27, 75, 0.05), 0 12px 32px -20px rgba(29, 27, 75, 0.28)',
    pop: `0 0 0 1px ${colors.light.line}, 0 24px 56px -16px rgba(29, 27, 75, 0.32)`,
    glow: '0 10px 24px -10px rgba(255, 90, 70, 0.65)',
    sticker: `3px 3px 0 0 ${colors.light.stickerShadow}`,
    stickerSm: `2px 2px 0 0 ${colors.light.stickerShadow}`,
  },
}

/**
 * Polices chargées par src/theme/fonts.ts. Une famille par graisse : sur iOS, `fontWeight`
 * ne sélectionne pas la bonne graisse d'une police personnalisée.
 */
export const fonts = {
  display: 'BricolageGrotesque-800',
  displayBold: 'BricolageGrotesque-700',
  regular: 'Figtree-400',
  medium: 'Figtree-500',
  semibold: 'Figtree-600',
  bold: 'Figtree-700',
  extrabold: 'Figtree-800',
} as const

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'meta' | 'micro'

/**
 * Échelle typographique (DESIGN.md §4), adaptée au téléphone : le « display » du site
 * (44 → 88 px) est ramené à 40 pt. Tailles de base : Dynamic Type les agrandit, plafonnées par
 * `maxFontSizeMultiplier` (voir MAX_FONT_SCALE).
 */
export const typography: Record<
  TextVariant,
  { fontFamily: string; fontSize: number; lineHeight: number; letterSpacing?: number }
> = {
  display: { fontFamily: fonts.display, fontSize: 40, lineHeight: 40, letterSpacing: -1.4 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 31, letterSpacing: -0.56 },
  heading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 24 },
  meta: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  micro: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
}

/**
 * Plafond de Dynamic Type par variante : le texte suit la taille choisie dans iOS, sans casser la
 * mise en page (les gros titres grossissent moins que le texte courant).
 */
export const MAX_FONT_SCALE: Record<TextVariant, number> = {
  display: 1.3,
  title: 1.5,
  heading: 1.8,
  body: 2,
  bodyStrong: 2,
  meta: 2,
  micro: 1.6,
}
