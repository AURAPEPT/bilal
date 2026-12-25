// Point d'entrée : node server/index.js
import path from 'node:path';
import { createApp } from './app.js';
import { closePdf } from './pdf.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || 'data');

const { app, jobs } = createApp({ dataDir, log: console });
// adresse utilisée par le navigateur interne qui fabrique les PDF
app.locals.selfUrl = process.env.INTERNAL_URL || `http://127.0.0.1:${port}`;
const server = app.listen(port, host, () => {
  console.log(`Report-dresser démarré sur http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (données : ${dataDir})`);
});
const stopJobs = jobs.startScheduler();
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => { stopJobs(); await closePdf().catch(() => {}); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
}
