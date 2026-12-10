#!/usr/bin/env node
/*
 * Copie dans src/shared/ le code ISOMORPHE du site (types de la base, erreurs, règles,
 * libellés, schémas zod des profils) pour que l'appli et le site parlent exactement la même
 * langue. Le site reste la source : ne modifie jamais src/shared/ à la main.
 *
 *   npm run sync:shared            # (re)génère src/shared/
 *   npm run sync:shared -- --check # échoue (code 1) si src/shared/ n'est plus à jour
 *
 * Dossier du site : ../entre-deux-app par défaut, ou la variable ENTRE_DEUX_APP_DIR.
 *
 * Le script est rejouable à volonté (d'autres agents font évoluer errors.ts et
 * database.types.ts) : il réécrit chaque fichier, supprime ceux qui ne sont plus copiés,
 * et refuse de copier un fichier qui importe un module non partagé (Next.js, serveur…).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const siteRoot = resolve(root, process.env.ENTRE_DEUX_APP_DIR ?? '../entre-deux-app')
const siteSrc = join(siteRoot, 'src')
const sharedDir = join(root, 'src', 'shared')
const checkOnly = process.argv.includes('--check')

/** Fichiers copiés tels quels : chemin dans le site (src/) → chemin dans src/shared/. */
const COPIES = {
  'lib/database.types.ts': 'database.types.ts',
  'lib/errors.ts': 'errors.ts',
  'config/site.ts': 'config/site.ts',
  'config/policy.ts': 'config/policy.ts',
  'lib/profiles/types.ts': 'profiles/types.ts',
  'lib/profiles/validation.ts': 'profiles/validation.ts',
  'lib/posts/types.ts': 'posts/types.ts',
  'lib/offers/types.ts': 'offers/types.ts',
  'lib/offers/rules.ts': 'offers/rules.ts',
  'lib/communities/types.ts': 'communities/types.ts',
  'lib/messages/types.ts': 'messages/types.ts',
  'lib/moderation/labels.ts': 'moderation/labels.ts',
}

/**
 * Blocs extraits de fichiers qui ne sont PAS isomorphes (composant React, envoi navigateur) :
 * seules les déclarations listées sont recopiées, à l'identique.
 */
const EXTRACTS = [
  {
    from: 'components/ui/badge.tsx',
    to: 'labels.ts',
    description: 'Libellés officiels des catégories de posts et des types de contrat.',
    prelude: [
      "import type { Enums } from './database.types'",
      '',
      "export type PostCategory = Enums<'post_category'>",
      "export type ContractType = Enums<'contract_type'>",
    ],
    declarations: ['CATEGORY_LABELS', 'CATEGORY_HINTS', 'CONTRACT_LABELS'],
  },
  {
    from: 'lib/media/upload.ts',
    to: 'media-limits.ts',
    description: 'Limites des buckets Storage et tailles maximales des images.',
    prelude: [],
    declarations: ['MediaBucket', 'MediaKind', 'MIB', 'MEDIA_LIMITS', 'MAX_IMAGE_DIMENSION', 'MAX_AVATAR_DIMENSION'],
    exportAll: true,
  },
]

const sourceToShared = new Map(Object.entries(COPIES).map(([from, to]) => [from.replace(/\.ts$/, ''), to.replace(/\.ts$/, '')]))

function header(sourcePath, extra = '') {
  return [
    '/*',
    ` * Généré par scripts/sync-shared.mjs depuis entre-deux-app/src/${sourcePath}.`,
    ' * Ne pas modifier à la main : corriger le site, puis relancer `npm run sync:shared`.',
    ...(extra ? [` * ${extra}`] : []),
    ' */',
    '',
  ].join('\n')
}

/** Réécrit `@/…` et les imports relatifs vers les chemins de src/shared/. */
function rewriteImports(code, sourcePath, targetPath) {
  const sourceDir = posix.dirname(sourcePath)
  const targetDir = posix.dirname(targetPath)
  return code.replace(/(from\s+|import\s+)(['"])([^'"]+)\2/g, (match, keyword, quote, specifier) => {
    if (!specifier.startsWith('@/') && !specifier.startsWith('.')) {
      if (specifier === 'zod') return match
      throw new Error(`${sourcePath} importe « ${specifier} » : dépendance non partagée.`)
    }
    const sitePath = specifier.startsWith('@/')
      ? specifier.slice(2)
      : posix.normalize(posix.join(sourceDir, specifier))
    const shared = sourceToShared.get(sitePath)
    if (!shared) {
      throw new Error(`${sourcePath} importe « ${specifier} », qui n'est pas copié dans src/shared/ (ajoute-le à COPIES).`)
    }
    let relativePath = posix.relative(targetDir, shared)
    if (!relativePath.startsWith('.')) relativePath = `./${relativePath}`
    return `${keyword}${quote}${relativePath}${quote}`
  })
}

/** Retrouve une déclaration de premier niveau (`export const X`, `const X`, `export type X`). */
function extractDeclaration(code, name, sourcePath) {
  const start = new RegExp(`^(export )?(const|type) ${name}\\b`, 'm').exec(code)
  if (!start) throw new Error(`${sourcePath} : déclaration « ${name} » introuvable.`)
  const lines = code.slice(start.index).split('\n')
  const out = []
  let depth = 0
  for (const line of lines) {
    out.push(line)
    for (const char of line) {
      if (char === '{' || char === '[' || char === '(') depth++
      else if (char === '}' || char === ']' || char === ')') depth--
    }
    if (depth === 0 && !/[=|&,]\s*$/.test(line)) break
  }
  // Recopie aussi le commentaire JSDoc qui précède, s'il y en a un.
  const before = code.slice(0, start.index).trimEnd()
  const lastDoc = before.lastIndexOf('/**')
  const candidate = lastDoc >= 0 ? before.slice(lastDoc) : ''
  const doc = candidate.endsWith('*/') && candidate.indexOf('*/') === candidate.length - 2 ? candidate : null
  return `${doc ? `${doc}\n` : ''}${out.join('\n')}`
}

function generate() {
  const files = new Map()
  for (const [from, to] of Object.entries(COPIES)) {
    const code = readFileSync(join(siteSrc, from), 'utf8')
    if (/^\s*['"](use client|use server|server-only)['"]/m.test(code) || code.includes("'server-only'")) {
      throw new Error(`${from} n'est pas isomorphe (directive serveur/client).`)
    }
    files.set(to, header(from) + rewriteImports(code, from, to))
  }
  for (const extract of EXTRACTS) {
    const code = readFileSync(join(siteSrc, extract.from), 'utf8')
    const blocks = extract.declarations.map((name) => {
      const block = extractDeclaration(code, name, extract.from)
      return extract.exportAll && !block.includes(`export `) ? block.replace(/^(const|type) /m, 'export $1 ') : block
    })
    const body = [...extract.prelude, ...(extract.prelude.length ? [''] : []), blocks.join('\n\n'), '']
    files.set(extract.to, header(extract.from, extract.description) + body.join('\n'))
  }
  return files
}

function listFiles(dir, base = dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? listFiles(path, base) : [relative(base, path).split('\\').join('/')]
  })
}

function main() {
  if (!existsSync(siteSrc)) {
    console.error(`Dossier du site introuvable : ${siteSrc}\nDéfinis ENTRE_DEUX_APP_DIR vers le dossier entre-deux-app.`)
    process.exit(1)
  }
  const files = generate()
  const existing = listFiles(sharedDir)
  const stale = existing.filter((file) => !files.has(file))
  const changed = [...files].filter(([file, content]) => {
    const path = join(sharedDir, file)
    return !existsSync(path) || readFileSync(path, 'utf8') !== content
  })

  if (checkOnly) {
    if (changed.length === 0 && stale.length === 0) {
      console.log(`src/shared/ est à jour (${files.size} fichiers).`)
      return
    }
    for (const [file] of changed) console.error(`  à régénérer : src/shared/${file}`)
    for (const file of stale) console.error(`  en trop : src/shared/${file}`)
    console.error('src/shared/ n’est plus à jour : lance `npm run sync:shared`.')
    process.exit(1)
  }

  for (const file of stale) rmSync(join(sharedDir, file))
  for (const [file, content] of files) {
    const path = join(sharedDir, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
  }
  console.log(
    `src/shared/ : ${files.size} fichiers (${changed.length} mis à jour, ${stale.length} supprimés) depuis ${relative(root, siteSrc)}.`,
  )
}

main()
