// Point d'entrée : node server/index.js
import path from 'node:path';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const dataDir = path.resolve(process.env.DATA_DIR || 'data');

const { app } = createApp({ dataDir, log: console });
app.listen(port, host, () => {
  console.log(`Report-dresser démarré sur http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (données : ${dataDir})`);
});
