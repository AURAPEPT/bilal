#!/usr/bin/env node
/*
 * Génère les images de l'appli (assets/) à partir de SVG dessinés ici :
 *   - icon.png          1024×1024, OPAQUE (sans canal alpha) : icône iOS « claire » (par défaut)
 *   - icon-dark.png     1024×1024, opaque : variante « sombre » (iOS 18 et plus)
 *   - icon-tinted.png   1024×1024, opaque, en niveaux de gris : variante « teintée » (iOS 18 et plus)
 *   - splash-icon.png   1024×1024, fond transparent : logo de l'écran de lancement
 *   - favicon.png       48×48 : export web (tests)
 *
 * Motif : le symbole d'Entre-Deux (un point, un trait d'union arrondi, un point : « entre
 * deux »), repris de src/components/ui/logo.tsx du site. Couleurs de la marque : indigo nuit
 * #0e0d22, corail #ff5a46, encre #1d1b4b.
 *
 * Rendu par le Chromium de Playwright déjà installé sur la machine (pas de dépendance du
 * projet ; ne lance jamais `playwright install`). Les PNG d'icône sont ensuite réécrits en
 * RGB 8 bits (type de couleur 2) : l'App Store refuse une icône avec canal alpha.
 *
 * Usage : npm run icons
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const require = createRequire(import.meta.url)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'assets')

const NIGHT = '#0e0d22'
const CORAL = '#ff5a46'
const INK = '#1d1b4b'

/** Le motif (point – pilule – point) sur une grille de 48, incliné de -16°. */
function motif(color) {
  return `<g transform="rotate(-16 24 24)" fill="${color}">
    <circle cx="10" cy="24" r="4.5" />
    <rect x="16.5" y="19.5" width="15" height="9" rx="4.5" />
    <circle cx="38" cy="24" r="4.5" />
  </g>`
}

/** Icône pleine page : fond uni + motif agrandi (≈ 72 % de la largeur). */
function iconSvg(background, color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
    <rect width="1024" height="1024" fill="${background}" />
    <g transform="translate(512 512) scale(19.5) translate(-24 -24)">${motif(color)}</g>
  </svg>`
}

/** Logo de l'écran de lancement : le carré corail du site avec le motif encre. */
function markSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}">
    <rect width="48" height="48" rx="15" fill="${CORAL}" />
    ${motif(INK)}
  </svg>`
}

function splashSvg() {
  // Logo à 60 % de la zone : marge pour le masque de l'écran de lancement.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
    <g transform="translate(205 205) scale(12.8)">
      <rect width="48" height="48" rx="15" fill="${CORAL}" />
      ${motif(INK)}
    </g>
  </svg>`
}

/* ---------- PNG : décodage RGBA 8 bits et réencodage RGB (sans alpha) ---------- */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Décode un PNG RGBA ou RGB 8 bits non entrelacé (ce que produit Chromium). */
function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('PNG invalide')
  let offset = 8
  let width = 0
  let height = 0
  let channels = 0
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      const bitDepth = data[8]
      const colorType = data[9]
      const interlace = data[12]
      if (bitDepth !== 8 || interlace !== 0 || (colorType !== 6 && colorType !== 2)) {
        throw new Error(`PNG non pris en charge (profondeur ${bitDepth}, type ${colorType}, entrelacement ${interlace})`)
      }
      channels = colorType === 6 ? 4 : 3
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const pixels = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[y * stride + x - channels] : 0
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
      const upLeft = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0
      let value = line[x]
      if (filter === 1) value += left
      else if (filter === 2) value += up
      else if (filter === 3) value += (left + up) >> 1
      else if (filter === 4) value += paeth(left, up, upLeft)
      pixels[y * stride + x] = value & 0xff
    }
  }
  return { width, height, channels, pixels }
}

/** Réencode en RGB 8 bits sans canal alpha (pixels transparents composés sur `background`). */
function encodeOpaquePng({ width, height, channels, pixels }, background = [0, 0, 0]) {
  const stride = width * 3
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    for (let x = 0; x < width; x++) {
      const source = (y * width + x) * channels
      const alpha = channels === 4 ? pixels[source + 3] / 255 : 1
      for (let c = 0; c < 3; c++) {
        raw[y * (stride + 1) + 1 + x * 3 + c] = Math.round(pixels[source + c] * alpha + background[c] * (1 - alpha))
      }
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // profondeur
  header[9] = 2 // RGB, sans alpha
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff]
}

/* ---------- Rendu ---------- */

async function main() {
  let chromium
  try {
    ;({ chromium } = require('playwright'))
  } catch {
    console.error('Playwright introuvable : ce script utilise le Chromium déjà installé (ne lance pas `playwright install`).')
    process.exit(1)
  }
  mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 })

    async function render(svg, size, transparent) {
      await page.setViewportSize({ width: size, height: size })
      await page.setContent(
        `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`,
      )
      return page.screenshot({ type: 'png', omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } })
    }

    const icons = [
      { file: 'icon.png', svg: iconSvg(NIGHT, CORAL), background: NIGHT },
      // Variante sombre : fond plus profond, même motif corail.
      { file: 'icon-dark.png', svg: iconSvg('#07061a', CORAL), background: '#07061a' },
      // Variante teintée : niveaux de gris, iOS applique la teinte choisie par la personne.
      { file: 'icon-tinted.png', svg: iconSvg('#000000', '#e8e8e8'), background: '#000000' },
    ]
    for (const icon of icons) {
      const png = await render(icon.svg, 1024, false)
      writeFileSync(join(out, icon.file), encodeOpaquePng(decodePng(png), hexToRgb(icon.background)))
      console.log(`assets/${icon.file} (1024×1024, RGB sans alpha)`)
    }

    writeFileSync(join(out, 'splash-icon.png'), await render(splashSvg(), 1024, true))
    console.log('assets/splash-icon.png (1024×1024, fond transparent)')

    writeFileSync(join(out, 'favicon.png'), await render(markSvg(48), 48, true))
    console.log('assets/favicon.png (48×48)')
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
