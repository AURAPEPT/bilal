// Restauration d'une sauvegarde — À LANCER SERVEUR ARRÊTÉ.
//   npm run restore                    liste les sauvegardes disponibles
//   npm run restore -- <nom|dossier>   restaure
// La base actuelle est renommée (« .avant-restauration-… »), jamais supprimée.
import fs from 'node:fs';
import path from 'node:path';
import { restoreBackup, listBackups, backupRoot } from '../server/backup.js';

const dataDir = path.resolve(process.env.DATA_DIR || 'data');
const arg = process.argv[2];
if (!arg) {
  const list = listBackups(dataDir);
  console.log(`Sauvegardes dans ${backupRoot(dataDir)} :`);
  for (const b of list) console.log(`  ${b.name}  ${b.reason || ''}  test de restauration : ${b.restoreTest}  ${b.counts ? b.counts.reports + ' rapports' : ''}`);
  if (!list.length) console.log('  (aucune)');
  console.log('\nRestaurer : npm run restore -- <nom>   (serveur arrêté)');
  process.exit(0);
}
const src = fs.existsSync(path.join(backupRoot(dataDir), arg)) ? path.join(backupRoot(dataDir), arg) : path.resolve(arg);
try {
  const counts = restoreBackup(src, dataDir);
  console.log(`Sauvegarde restaurée dans ${dataDir} :`, counts);
} catch (e) { console.error('Échec :', e.message); process.exit(1); }
