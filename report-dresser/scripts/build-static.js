// Fabrique la version test statique (GitHub Pages ou tout hébergement de fichiers) :
//   npm run build:static            -> dossier dist-static/
//   npm run build:static -- <dossier>
// Le code du serveur est regroupé pour le navigateur (esbuild) avec des
// équivalents de express, node:sqlite (sql.js), node:fs, node:crypto…
// Aucune donnée (classeur modèle, clients, comptes) n'est incluse.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist-static'));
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

// 1. interface : public/ et shared/ (sans le service worker, inutile ici)
fs.cpSync(path.join(ROOT, 'public'), OUT, { recursive: true, filter: (src) => path.basename(src) !== 'sw.js' });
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
  .replace('<html lang="fr">', '<html lang="fr" data-static="1">')
  .replace('<title>Report-dresser</title>', '<title>Report-dresser — version test</title>\n  <meta name="robots" content="noindex, nofollow">')
  .replace(/(href|src)="\/(?!\/)/g, '$1="'));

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
  define: { global: 'globalThis' },
  plugins: [shimPlugin],
  logLevel: 'warning',
});
fs.copyFileSync(path.join(ROOT, 'node_modules', 'sql.js', 'dist', 'sql-wasm-browser.wasm'), path.join(OUT, 'local', 'sql-wasm.wasm'));

// garde-fou : jamais de classeur ni de base de données dans la version publiée
const bad = walk(OUT).filter((f) => /\.(xlsm|xlsx|db|sqlite)$/i.test(f));
if (bad.length) throw new Error('Fichiers interdits dans la version statique : ' + bad.join(', '));

const size = walk(OUT).reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(`Version test générée dans ${OUT} (${walk(OUT).length} fichiers, ${(size / 1048576).toFixed(1)} Mo)`);
