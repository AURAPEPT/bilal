#!/usr/bin/env node
/**
 * Export web de l'appli branché sur la PILE LOCALE du site (../entre-deux-app), pour les
 * captures d'écran et les parcours Playwright. Aucun mode de démonstration : on se connecte
 * avec un vrai compte de la base locale, créé à la volée par le code reçu par e-mail.
 *
 *   node scripts/web-local.mjs export        # export web avec les variables de la pile locale
 *   node scripts/web-local.mjs serve         # sert l'export sur http://127.0.0.1:8081
 *   node scripts/web-local.mjs code <e-mail> # affiche le dernier code reçu par cette adresse
 *
 * Même origine pour tout (pas de CORS) : le serveur relaie
 *   /auth/v1, /rest/v1, /storage/v1 → Supabase local (127.0.0.1:54321)
 *   /api/v1                         → site Next.js (`next start`, 127.0.0.1:3000)
 * et l'appli est exportée avec EXPO_PUBLIC_SUPABASE_URL = EXPO_PUBLIC_SITE_URL = cette origine.
 *
 * Clé `anon` lue dans ../entre-deux-app/.env.e2e (écrit par `npm run stack:up` du site) au
 * moment de l'export : elle n'est jamais recopiée dans ce dépôt (dist/ est ignoré par git).
 * Procédure complète : docs/TESTING.md, « Export web sur la pile locale ».
 *
 * Variables : ENTRE_DEUX_APP_DIR (défaut ../entre-deux-app), WEB_LOCAL_PORT (8081),
 * LOCAL_SUPABASE_ORIGIN (http://127.0.0.1:54321), LOCAL_SITE_ORIGIN (http://127.0.0.1:3000),
 * LOCAL_MAIL_ORIGIN (http://127.0.0.1:54324).
 */
import { spawnSync } from 'node:child_process'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const APP_DIR = resolve(ROOT, process.env.ENTRE_DEUX_APP_DIR ?? '../entre-deux-app')
const PORT = Number(process.env.WEB_LOCAL_PORT ?? 8081)
const ORIGIN = `http://127.0.0.1:${PORT}`
const SUPABASE = new URL(process.env.LOCAL_SUPABASE_ORIGIN ?? 'http://127.0.0.1:54321')
const SITE = new URL(process.env.LOCAL_SITE_ORIGIN ?? 'http://127.0.0.1:3000')
const MAIL = process.env.LOCAL_MAIL_ORIGIN ?? 'http://127.0.0.1:54324'
const OUT_DIR = join(ROOT, 'dist', 'web-local')

const SUPABASE_PREFIXES = ['/auth/v1', '/rest/v1', '/storage/v1', '/realtime/v1']
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
}

function fail(message) {
  console.error(`web-local : ${message}`)
  process.exit(1)
}

/** Lit une variable d'un fichier .env simple (sans l'afficher). */
function readDotenv(file, name) {
  if (!existsSync(file)) return null
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (match && match[1] === name) return match[2].replace(/^["']|["']$/g, '')
  }
  return null
}

function exportWeb() {
  const envFile = join(APP_DIR, '.env.e2e')
  const anonKey = readDotenv(envFile, 'NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (!anonKey) fail(`clé anon introuvable dans ${envFile} : lancer \`npm run stack:up\` dans entre-deux-app.`)
  const env = {
    ...process.env,
    CI: '1',
    EXPO_PUBLIC_SUPABASE_URL: ORIGIN,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: anonKey,
    EXPO_PUBLIC_SITE_URL: ORIGIN,
    EXPO_PUBLIC_CONTACT_EMAIL: 'contact@entre-deux.test',
    // Google et Apple sont désactivés dans la pile locale (docs/TESTING.md du site).
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '',
  }
  console.log(`Export web pour ${ORIGIN} → ${OUT_DIR}`)
  const result = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', OUT_DIR, '--clear'], {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  })
  process.exit(result.status ?? 1)
}

function proxy(req, res, target, { stripOrigin }) {
  const headers = { ...req.headers, host: target.host }
  if (stripOrigin) {
    // Requête de même origine pour le navigateur : inutile (et refusé) de présenter l'origine
    // à la passerelle locale, qui n'accepte que celles du site.
    delete headers.origin
    delete headers.referer
  }
  const upstream = http.request(
    { hostname: target.hostname, port: target.port, method: req.method, path: req.url, headers },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
      upstreamRes.pipe(res)
    },
  )
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy()
    res.writeHead(502, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'unavailable', message: `Service local injoignable (${target.origin}).` }))
  })
  req.pipe(upstream)
}

function serveStatic(req, res) {
  const pathname = decodeURIComponent(new URL(req.url, ORIGIN).pathname)
  const candidate = normalize(join(OUT_DIR, pathname))
  const inside = candidate === OUT_DIR || candidate.startsWith(OUT_DIR + sep)
  let file = inside && existsSync(candidate) && statSync(candidate).isFile() ? candidate : null
  // Application à page unique : toute adresse inconnue sert index.html (Expo Router route ensuite).
  if (!file) file = join(OUT_DIR, 'index.html')
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'cache-control': file.endsWith('index.html') ? 'no-store' : 'public, max-age=3600',
  })
  createReadStream(file).pipe(res)
}

function serve() {
  if (!existsSync(join(OUT_DIR, 'index.html'))) fail('aucun export trouvé : lancer d\'abord `node scripts/web-local.mjs export`.')
  const server = http.createServer((req, res) => {
    const path = req.url ?? '/'
    if (SUPABASE_PREFIXES.some((prefix) => path.startsWith(prefix))) return proxy(req, res, SUPABASE, { stripOrigin: true })
    if (path.startsWith('/api/v1/')) return proxy(req, res, SITE, { stripOrigin: false })
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      return res.end()
    }
    return serveStatic(req, res)
  })
  // WebSocket (Realtime) : relayé tel quel ; la pile locale répond qu'il n'est pas disponible.
  server.on('upgrade', (req, socket, head) => {
    const upstream = net.connect(Number(SUPABASE.port), SUPABASE.hostname, () => {
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n`)
      for (const [name, value] of Object.entries(req.headers)) {
        if (name === 'origin') continue
        upstream.write(`${name}: ${name === 'host' ? SUPABASE.host : value}\r\n`)
      }
      upstream.write('\r\n')
      upstream.write(head)
      upstream.pipe(socket).pipe(upstream)
    })
    upstream.on('error', () => socket.destroy())
    socket.on('error', () => upstream.destroy())
  })
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Appli web locale : ${ORIGIN}`)
    console.log(`  Supabase → ${SUPABASE.origin}   /api/v1 → ${SITE.origin}`)
    console.log(`  Code de connexion : node scripts/web-local.mjs code <adresse>@entre-deux.test`)
  })
}

async function code(address) {
  if (!address) fail('usage : node scripts/web-local.mjs code <adresse>')
  const response = await fetch(`${MAIL}/messages/latest?to=${encodeURIComponent(address)}`).catch(() => null)
  if (!response) fail(`boîte mail locale injoignable (${MAIL}).`)
  if (response.status === 404) fail(`aucun e-mail pour ${address}.`)
  const message = await response.json()
  if (!message.otp) fail('le dernier e-mail ne contient pas de code.')
  console.log(message.otp)
}

const [command, argument] = process.argv.slice(2)
if (command === 'export') exportWeb()
else if (command === 'serve') serve()
else if (command === 'code') await code(argument)
else fail('commande attendue : export | serve | code <adresse>')
