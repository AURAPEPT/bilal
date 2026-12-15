// Sauvegardes : copie cohérente de la base (VACUUM INTO, possible serveur en
// marche), du classeur modèle et des logos, puis TEST DE RESTAURATION de la
// copie (ouverture, contrôle d'intégrité, comparaison des volumes).
//   BACKUP_DIR   dossier des sauvegardes (défaut : DATA_DIR/backups) — idéalement
//                un autre disque ou un partage réseau
//   BACKUP_KEEP  nombre de sauvegardes conservées (défaut : 14)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import JSZip from 'jszip';

export const backupRoot = (dataDir) => path.resolve(process.env.BACKUP_DIR || path.join(dataDir, 'backups'));
const TABLES = ['users', 'reports', 'attachments', 'certificates', 'settings'];
const NAME = /^\d{4}-\d{2}-\d{2}_\d{6}(-\d+)?$/;

function counts(db) {
  const out = {};
  for (const t of TABLES) out[t] = db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
  return out;
}

export function verifyBackup(dir) {
  const f = path.join(dir, 'report-dresser.db');
  const db = new DatabaseSync(f, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check').get();
    const ok = Object.values(integrity)[0] === 'ok';
    return { ok, counts: counts(db) };
  } finally { db.close(); }
}

export function runBackup(db, dataDir, { reason = 'auto' } = {}) {
  const root = backupRoot(dataDir);
  fs.mkdirSync(root, { recursive: true });
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  let name = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  let dir = path.join(root, name);
  for (let i = 1; fs.existsSync(dir); i++) { dir = path.join(root, name + '-' + i); }
  name = path.basename(dir);
  fs.mkdirSync(dir);
  const started = Date.now();
  const target = path.join(dir, 'report-dresser.db');
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  // secret.key : nécessaire pour relire les secrets de double authentification après restauration
  for (const f of ['template.xlsm', 'secret.key']) if (fs.existsSync(path.join(dataDir, f))) fs.copyFileSync(path.join(dataDir, f), path.join(dir, f));
  if (fs.existsSync(path.join(dir, 'secret.key'))) fs.chmodSync(path.join(dir, 'secret.key'), 0o600);
  const assets = path.join(dataDir, 'assets');
  if (fs.existsSync(assets)) fs.cpSync(assets, path.join(dir, 'assets'), { recursive: true });
  const source = counts(db);
  const check = verifyBackup(dir);
  const same = TABLES.every((t) => check.counts[t] === source[t]);
  const manifest = {
    name, reason, at: d.toISOString(), durationMs: Date.now() - started, size: fs.statSync(target).size,
    counts: check.counts, restoreTest: check.ok && same ? 'ok' : 'echec',
    detail: check.ok ? (same ? 'Copie ouverte, intégrité vérifiée, volumes identiques à la base.' : 'Volumes différents de la base.') : 'Contrôle d\'intégrité en échec.',
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  prune(root);
  return manifest;
}

function prune(root) {
  const keep = Math.max(1, Number(process.env.BACKUP_KEEP || 14));
  const all = fs.readdirSync(root).filter((n) => NAME.test(n)).sort();
  for (const n of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(root, n), { recursive: true, force: true });
}

export function listBackups(dataDir) {
  const root = backupRoot(dataDir);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((n) => NAME.test(n)).sort().reverse().map((n) => {
    try { return JSON.parse(fs.readFileSync(path.join(root, n, 'manifest.json'), 'utf8')); } catch { return { name: n, restoreTest: 'inconnu' }; }
  });
}

export async function zipBackup(dataDir, name) {
  if (!NAME.test(String(name))) throw new Error('Sauvegarde inconnue');
  const dir = path.join(backupRoot(dataDir), name);
  if (!fs.existsSync(dir)) throw new Error('Sauvegarde inconnue');
  const zip = new JSZip();
  const add = (d, prefix) => {
    for (const f of fs.readdirSync(d)) {
      const full = path.join(d, f);
      if (fs.statSync(full).isDirectory()) add(full, prefix + f + '/');
      else zip.file(prefix + f, fs.readFileSync(full));
    }
  };
  add(dir, name + '/');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

// Restauration (serveur ARRÊTÉ) : la base actuelle est mise de côté, pas supprimée.
export function restoreBackup(backupDir, dataDir) {
  const check = verifyBackup(backupDir);
  if (!check.ok) throw new Error('La sauvegarde est corrompue : restauration annulée.');
  fs.mkdirSync(dataDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dbf = path.join(dataDir, 'report-dresser.db');
  for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(dbf + ext)) fs.renameSync(dbf + ext, `${dbf}${ext}.avant-restauration-${stamp}`);
  fs.copyFileSync(path.join(backupDir, 'report-dresser.db'), dbf);
  for (const f of ['template.xlsm', 'secret.key']) if (fs.existsSync(path.join(backupDir, f))) fs.copyFileSync(path.join(backupDir, f), path.join(dataDir, f));
  if (fs.existsSync(path.join(backupDir, 'assets'))) fs.cpSync(path.join(backupDir, 'assets'), path.join(dataDir, 'assets'), { recursive: true });
  return check.counts;
}
