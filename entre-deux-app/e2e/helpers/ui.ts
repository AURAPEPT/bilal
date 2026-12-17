// Aides des tests navigateur (projets mobile/desktop, e2e/ui).
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page, type TestInfo } from '@playwright/test';
import { loginInBrowser } from './browser';
import type { TestUser } from './users';

/** Ouvre un contexte navigateur distinct, connecté en tant que `user` (mêmes options que le projet). */
export async function userPage(
  browser: Browser,
  user: TestUser,
  testInfo: TestInfo,
  overrides: BrowserContextOptions = {},
): Promise<{ context: BrowserContext; page: Page }> {
  const { viewport, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId, baseURL } = testInfo.project.use;
  const context = await browser.newContext({
    viewport,
    isMobile,
    hasTouch,
    deviceScaleFactor,
    locale,
    timezoneId,
    baseURL,
    ...overrides,
  });
  await loginInBrowser(context, user);
  const page = await context.newPage();
  return { context, page };
}

/** Vrai si le projet courant est « mobile » (barre d'onglets en bas, pas de rail). */
export function isMobile(testInfo: TestInfo): boolean {
  return testInfo.project.name === 'mobile';
}

/** Aucun débordement horizontal (bug classique sur mobile). */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  expect(overflow, 'la page déborde horizontalement').toBeLessThanOrEqual(1);
}

/** Dossier des captures de la vérification visuelle (QA_SHOTS_DIR, sinon test-results/qa). */
export function shotsDir(): string {
  const dir = process.env.QA_SHOTS_DIR || path.join(__dirname, '..', '..', 'test-results', 'qa');
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Erreurs de console / exceptions de page relevées pendant un test (hors bruit connu). */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Realtime absent de la pile locale (501) : bruit attendu.
    if (/realtime|websocket|501/i.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

/**
 * Vrai PNG (dégradé RVB, `size`×`size`) construit sans dépendance (zlib + CRC32 de Node) :
 * octets magiques, IHDR, IDAT, IEND valides, comme une photo envoyée depuis un téléphone.
 */
export function realPng(size = 64, seed = 0): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // profondeur
  ihdr[9] = 2; // RVB
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // filtre « None »
    for (let x = 0; x < size; x++) {
      raw[row + 1 + x * 3] = (x * 4 + seed) & 0xff;
      raw[row + 2 + x * 3] = (y * 4) & 0xff;
      raw[row + 3 + x * 3] = (128 + seed * 7) & 0xff;
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Toast affiché dans la région « Alertes et confirmations » (évite les doublons des zones aria-live). */
export function toast(page: Page, text: string | RegExp) {
  return page.getByRole('region', { name: /Alertes et confirmations/ }).getByText(text).first();
}
