#!/usr/bin/env node
/*
 * Vérification avant mise en ligne (agent JURIDIQUE).
 *
 * Lit src/config/site.ts comme du texte brut (aucune dépendance, aucune compilation) et liste les
 * champs de l'objet `site` qui valent encore 'À_COMPLÉTER' (identité de l'éditeur, contacts
 * légaux, hébergeurs…). Les commentaires sont ignorés.
 *
 * Usage : node scripts/check-launch.mjs
 * Code de sortie : 0 = rien à compléter ; 1 = des champs restent à compléter ; 2 = fichier illisible.
 *
 * Ce contrôle est nécessaire mais pas suffisant : voir la liste « Avant la mise en ligne » de
 * docs/CONFORMITE.md (contrats de sous-traitance, régions UE, registre, AIPD, relecture juridique…).
 */
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const MARKER = 'À_COMPLÉTER'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const file = join(root, 'src', 'config', 'site.ts')
const shownFile = relative(process.cwd(), file) || file

/** Découpe le source en jetons utiles (chaînes, identifiants, ponctuation), sans les commentaires. */
function tokenize(source) {
  const tokens = []
  let line = 1
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    const next = source[i + 1]
    if (ch === '\n') {
      line += 1
      i += 1
    } else if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i += 1
    } else if (ch === '/' && next === '*') {
      i += 2
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line += 1
        i += 1
      }
      i += 2
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const startLine = line
      let value = ''
      i += 1
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\') {
          value += source[i + 1] ?? ''
          i += 2
          continue
        }
        if (source[i] === '\n') line += 1
        value += source[i]
        i += 1
      }
      i += 1
      tokens.push({ type: 'string', value, line: startLine })
    } else if (/[A-Za-z_$]/.test(ch)) {
      let value = ''
      while (i < source.length && /[\w$]/.test(source[i])) {
        value += source[i]
        i += 1
      }
      tokens.push({ type: 'ident', value, line })
    } else if ('{}[]:,='.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, line })
      i += 1
    } else {
      i += 1
    }
  }
  return tokens
}

/** Parcourt le littéral objet `export const site … = { … }` et renvoie les champs à compléter. */
function findMissing(tokens) {
  let start = -1
  for (let k = 0; k < tokens.length - 2; k += 1) {
    if (tokens[k].value === 'const' && tokens[k + 1].value === 'site') {
      for (let j = k + 2; j < tokens.length; j += 1) {
        if (tokens[j].value === '=' && tokens[j + 1]?.value === '{') {
          start = j + 1
          break
        }
      }
      break
    }
  }
  if (start < 0) throw new Error("objet `export const site = { … }` introuvable")

  const missing = []
  // Pile des conteneurs : { kind: 'object' | 'array', key, index }
  const stack = []
  let pendingKey = null

  const pathOf = (leafKey) => {
    const parts = []
    for (const frame of stack) {
      if (frame.key !== null) parts.push(frame.key)
      if (frame.kind === 'array') parts.push(`[${frame.index}]`)
    }
    if (leafKey !== null) parts.push(leafKey)
    return parts.join('.').replace(/\.\[/g, '[')
  }

  for (let k = start; k < tokens.length; k += 1) {
    const token = tokens[k]
    const top = stack[stack.length - 1]
    if (token.value === '{' || token.value === '[') {
      const key = top && top.kind === 'object' ? pendingKey : null
      stack.push({ kind: token.value === '{' ? 'object' : 'array', key, index: 0 })
      pendingKey = null
      continue
    }
    if (token.value === '}' || token.value === ']') {
      stack.pop()
      pendingKey = null
      if (stack.length === 0) break
      continue
    }
    if (token.value === ',') {
      if (top && top.kind === 'array') top.index += 1
      pendingKey = null
      continue
    }
    if ((token.type === 'ident' || token.type === 'string') && tokens[k + 1]?.value === ':' && top?.kind === 'object') {
      pendingKey = token.value
      k += 1
      continue
    }
    if (token.type === 'string' && token.value === MARKER) {
      missing.push({ path: pathOf(top?.kind === 'object' ? pendingKey : null), line: token.line })
    }
  }
  return missing
}

let source
try {
  source = readFileSync(file, 'utf8')
} catch (error) {
  console.error(`✗ Impossible de lire ${shownFile} : ${error.message}`)
  process.exit(2)
}

let missing
try {
  missing = findMissing(tokenize(source))
} catch (error) {
  console.error(`✗ ${shownFile} : ${error.message}`)
  process.exit(2)
}

// Révocation « Se connecter avec Apple » à la suppression d'un compte (appli iPhone,
// src/lib/account/apple.ts) : facultative, mais une configuration partielle la désactive sans
// bruit. Avertissement seulement (variables lues dans l'environnement du script).
const APPLE_VARS = ['APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_PRIVATE_KEY', 'APPLE_CLIENT_IDS']
const appleMissing = APPLE_VARS.filter((name) => (process.env[name] ?? '').trim() === '')
if (appleMissing.length > 0 && appleMissing.length < APPLE_VARS.length) {
  console.warn(`⚠ Révocation Apple désactivée : ${appleMissing.join(', ')} manque(nt) (les quatre variables sont nécessaires).`)
}

if (missing.length === 0) {
  console.log(`✓ ${shownFile} : aucune valeur « ${MARKER} ».`)
  console.log('  Pensez aussi à la liste « Avant la mise en ligne » de docs/CONFORMITE.md.')
  process.exit(0)
}

console.error(`✗ Lancement refusé : ${missing.length} champ(s) de ${shownFile} valent encore « ${MARKER} » :`)
for (const { path, line } of missing) {
  console.error(`  - site.${path} (ligne ${line})`)
}
console.error('\nRenseignez-les (informations fournies par l’éditeur, jamais inventées), puis relancez ce script.')
console.error('Détails et sources : docs/CONFORMITE.md.')
process.exit(1)
