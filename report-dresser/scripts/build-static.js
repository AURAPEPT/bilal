// Fabrique la version test statique (GitHub Pages ou tout hébergement de fichiers) :
//   npm run build:static            -> dossier dist-static/
//   npm run build:static -- <dossier>
//   npm run build:demo              -> dossier dist-demo/ : démo avec données fictives (static/demo-data.js),
//                                      stockage du navigateur séparé de celui de la version test
// Le code du serveur est regroupé pour le navigateur (esbuild) avec des
// équivalents de express, node:sqlite (sql.js), node:fs, node:crypto…
// Aucune donnée (classeur modèle, clients, comptes) n'est incluse.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = process.argv.includes('--demo');
const ARGS = process.argv.slice(2).filter((a) => a !== '--demo');
const OUT = path.resolve(ARGS[0] || path.join(ROOT, DEMO ? 'dist-demo' : 'dist-static'));
const SHIMS = path.join(ROOT, 'static', 'shims');

const SHIM_OF = {
  express: 'express.js', fs: 'fs.js', path: 'path.js', crypto: 'crypto.js', url: 'url.js', sqlite: 'sqlite.js',
  nodemailer: 'stub.js', qrcode: 'stub.js', 'playwright-core': 'stub.js',
};
const shimPlugin = {
  name: 'report-dresser-shims',
  setup(b) {
    b.onResolve({ filter: /^(node:)?(express|fs|path|crypto|url|sqlite|nodemailer|qrcode|playwright-core)$/ }, (args) => {
      const name = args.path.replace(/^node:/, '');
      return { path: path.join(SHIMS, SHIM_OF[name]) };
    });
  },
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// 1. interface : public/ et shared/
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true });
fs.cpSync(path.join(ROOT, 'shared'), path.join(OUT, 'shared'), { recursive: true });

// adresses absolues -> relatives (le site est servi dans un sous-dossier)
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(OUT).filter((x) => x.endsWith('.js'))) {
  const rel = path.relative(path.dirname(f), OUT).split(path.sep).join('/') || '.';
  const src = fs.readFileSync(f, 'utf8')
    .replace(/(from\s+|import\()(['"])\/shared\//g, `$1$2${rel}/shared/`)
    .replace(/(['"`(])\/img\//g, '$1img/');
  fs.writeFileSync(f, src);
}
const indexFile = path.join(OUT, 'index.html');
fs.writeFileSync(indexFile, fs.readFileSync(indexFile, 'utf8')
  .replace('<html lang="fr">', DEMO ? '<html lang="fr" data-static="1" data-demo="1">' : '<html lang="fr" data-static="1">')
  .replace('<title>Report-dresser</title>', `<title>Report-dresser — ${DEMO ? 'démo' : 'version test'}</title>\n  <meta name="robots" content="noindex, nofollow">`)
  .replace('<meta name="apple-mobile-web-app-title" content="Report-dresser">', `<meta name="apple-mobile-web-app-title" content="${DEMO ? 'Report démo' : 'Report test'}">`)
  .replace(/(href|src)="\/(?!\/)/g, '$1="'));

// application installable : nom distinct de la future version officielle, et service worker qui garde
// aussi le « serveur » du navigateur, pour que la version test s'ouvre sans réseau
const manifestFile = path.join(OUT, 'manifest.webmanifest');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
Object.assign(manifest, DEMO ? { name: 'Report-dresser (démo)', short_name: 'Report démo' } : { name: 'Report-dresser (version test)', short_name: 'Report test' });
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
const swFile = path.join(OUT, 'sw.js');
const MARK = '  /* fichiers propres à la version test */';
const sw = fs.readFileSync(swFile, 'utf8');
if (!sw.includes(MARK)) throw new Error('sw.js : repère des fichiers de la version test introuvable');
let swOut = sw.replace(MARK, "  'local/server.js', 'local/sql-wasm.wasm',");
// lecture de texte sur photo (scan des plaques) : Tesseract.js servi avec le site, sous vendor/ocr/
// (version LSTM seule : le navigateur choisit l'une des 3 variantes selon ce qu'il sait faire)
const NM = path.join(ROOT, 'node_modules');
const OCR_FILES = [
  ['tesseract.js/dist/tesseract.esm.min.js', 'tesseract.esm.min.js'],
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ...['', 'simd-', 'relaxedsimd-'].map((v) => [`tesseract.js-core/tesseract-core-${v}lstm.wasm.js`, `core/tesseract-core-${v}lstm.wasm.js`]),
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
  ['tesseract.js/LICENSE.md', 'LICENSE-tesseract.js.md'],
  ['tesseract.js-core/LICENSE', 'LICENSE-tesseract.js-core.txt'],
];
for (const [from, to] of OCR_FILES) {
  const dest = path.join(OUT, 'vendor', 'ocr', to);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(NM, from), dest);
}
const ver = (p) => JSON.parse(fs.readFileSync(path.join(NM, p, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(OUT, 'vendor', 'ocr', 'NOTICE.txt'), `Lecture de texte sur photo (scan des plaques signalétiques)
tesseract.js ${ver('tesseract.js')} — Apache-2.0 (LICENSE-tesseract.js.md)
tesseract.js-core ${ver('tesseract.js-core')} — Apache-2.0 (LICENSE-tesseract.js-core.txt)
@tesseract.js-data/eng ${ver('@tesseract.js-data/eng')} (4.0.0_best_int) — licence du paquet : ${JSON.parse(fs.readFileSync(path.join(NM, '@tesseract.js-data/eng/package.json'), 'utf8')).license}
`);

// carte des tournées : Leaflet servi avec le site, sous vendor/leaflet (module ES réduit)
const LEAFLET = path.join(NM, 'leaflet');
fs.mkdirSync(path.join(OUT, 'vendor', 'leaflet', 'images'), { recursive: true });
await build({ entryPoints: [path.join(LEAFLET, 'dist', 'leaflet-src.esm.js')], outfile: path.join(OUT, 'vendor', 'leaflet', 'leaflet-src.esm.js'),
  bundle: false, format: 'esm', minify: true, legalComments: 'inline', target: ['es2020'], logLevel: 'warning' });
fs.copyFileSync(path.join(LEAFLET, 'dist', 'leaflet.css'), path.join(OUT, 'vendor', 'leaflet', 'leaflet.css'));
for (const f of fs.readdirSync(path.join(LEAFLET, 'dist', 'images'))) fs.copyFileSync(path.join(LEAFLET, 'dist', 'images', f), path.join(OUT, 'vendor', 'leaflet', 'images', f));
fs.copyFileSync(path.join(LEAFLET, 'LICENSE'), path.join(OUT, 'vendor', 'leaflet', 'LICENSE.txt'));
fs.writeFileSync(path.join(OUT, 'vendor', 'leaflet', 'NOTICE.txt'), `Carte des tournées\nLeaflet ${ver('leaflet')} — BSD-2-Clause (LICENSE.txt)\nFonds de carte et géocodage : IGN, Géoplateforme (data.geopf.fr), chargés depuis internet.\n`);

// démo : cache à part (le même site github.io héberge la version test)
if (DEMO) {
  if ((swOut.match(/'rd-shell-/g) || []).length !== 2) throw new Error('sw.js : noms de cache inattendus');
  swOut = swOut.replaceAll("'rd-shell-", "'rdd-shell-");
}
fs.writeFileSync(swFile, swOut);

// 2. « serveur » dans le navigateur
await build({
  entryPoints: [path.join(ROOT, 'static', 'entry.js')],
  outfile: path.join(OUT, 'local', 'server.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  legalComments: 'linked',
  inject: [path.join(SHIMS, 'globals.js')],
  define: { global: 'globalThis', __RD_DEMO__: DEMO ? 'true' : 'false' },
  plugins: [shimPlugin],
  logLevel: 'warning',
});
fs.copyFileSync(path.join(ROOT, 'node_modules', 'sql.js', 'dist', 'sql-wasm-browser.wasm'), path.join(OUT, 'local', 'sql-wasm.wasm'));

// garde-fou : jamais de classeur ni de base de données dans la version publiée
const bad = walk(OUT).filter((f) => /\.(xlsm|xlsx|db|sqlite)$/i.test(f));
if (bad.length) throw new Error('Fichiers interdits dans la version statique : ' + bad.join(', '));

const size = walk(OUT).reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(`${DEMO ? 'Démo' : 'Version test'} générée dans ${OUT} (${walk(OUT).length} fichiers, ${(size / 1048576).toFixed(1)} Mo)`);
