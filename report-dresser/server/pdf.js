// Génération des PDF côté serveur : un Chromium sans interface ouvre la page
// du rapport en mode impression (exactement le rendu affiché à l'écran).
// CHROMIUM_PATH permet d'indiquer le navigateur (sinon détection automatique).
import fs from 'node:fs';
import path from 'node:path';

let browserP = null;
let idleTimer = null;
let users = 0;

export function findChromium() {
  const cands = [process.env.CHROMIUM_PATH, '/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome'];
  try {
    for (const d of fs.readdirSync('/opt/pw-browsers')) if (/^chromium-\d+$/.test(d)) cands.push(path.join('/opt/pw-browsers', d, 'chrome-linux64', 'chrome'));
  } catch { /* absent */ }
  return cands.find((p) => p && fs.existsSync(p)) || null;
}
export const pdfEnabled = () => !!findChromium();

async function browser() {
  if (!browserP) {
    const exe = findChromium();
    if (!exe) throw new Error('Génération PDF indisponible : aucun navigateur Chromium sur le serveur (CHROMIUM_PATH).');
    const { chromium } = await import('playwright-core');
    browserP = chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'] }).catch((e) => { browserP = null; throw e; });
  }
  return browserP;
}
function release() {
  users--;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (users > 0 || !browserP) return;
    const b = await browserP.catch(() => null);
    browserP = null;
    await b?.close().catch(() => {});
  }, 60000);
  idleTimer.unref?.();
}

// baseUrl : adresse interne du serveur ; cookie : session temporaire de l'utilisateur
export async function renderReportPdf({ baseUrl, cookieName, cookieValue, reportId, docs }) {
  users++;
  try {
    const b = await browser();
    const u = new URL(baseUrl);
    const ctx = await b.newContext({ viewport: { width: 1200, height: 1700 } });
    try {
      await ctx.addCookies([{ name: cookieName, value: encodeURIComponent(cookieValue), domain: u.hostname, path: '/', httpOnly: true, sameSite: 'Strict' }]);
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/rapports/${reportId}?print=${encodeURIComponent(docs.join(','))}`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForFunction(() => window.__printReady === true, null, { timeout: 20000 });
      await page.emulateMedia({ media: 'print' });
      return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    } finally { await ctx.close().catch(() => {}); }
  } finally { release(); }
}

export async function closePdf() {
  clearTimeout(idleTimer);
  const b = await browserP?.catch(() => null);
  browserP = null;
  await b?.close().catch(() => {});
}
