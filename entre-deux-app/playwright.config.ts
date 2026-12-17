// Tests de bout en bout contre la pile locale sans Docker (docs/TESTING.md).
//
//   npm run stack:up      # PostgreSQL + Auth + PostgREST + Storage + passerelle, écrit .env.e2e
//   npm run test:api      # e2e/api : sécurité de l'API, sans navigateur ni serveur Next
//   npm run test:v1       # e2e/v1 : routes /api/v1 de l'appli iPhone, sur `next start`
//   npm run test:e2e      # tous les projets ; mobile/desktop/v1 lancent `next start`
//                         # sur un build EXISTANT fait avec .env.e2e (pas de `next build` ici)
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const ROOT = __dirname;
const ENV_FILE = process.env.E2E_ENV_FILE || path.join(ROOT, '.env.e2e');

function loadEnvFile(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const vars: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return vars;
}

const stackEnv = loadEnvFile(ENV_FILE);
for (const [k, v] of Object.entries(stackEnv)) {
  if (process.env[k] === undefined) process.env[k] = v;
}

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
const argv = process.argv.join(' ');
const apiOnly = process.env.E2E_API_ONLY === '1' || /--project[= ]api(\s|$)/.test(argv);

// Navigateurs fournis par l'environnement : ne JAMAIS lancer `playwright install`.
const fallbackChromium = '/opt/pw-browsers/chromium';
const launchOptions =
  !process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(fallbackChromium) ? { executablePath: fallbackChromium } : {};

if (!apiOnly && !process.env.TEST_WORKER_INDEX && !process.env.E2E_BASE_URL && !existsSync(path.join(ROOT, process.env.NEXT_DIST_DIR || '.next', 'BUILD_ID'))) {
  console.warn(
    '[playwright] aucun build Next.js (.next/BUILD_ID, ou $NEXT_DIST_DIR/BUILD_ID) : les projets mobile/desktop échoueront.\n' +
      '  Construire avec les variables de la pile : set -a; . ./.env.e2e; set +a; npx next build',
  );
}

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || BASE_URL,
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    launchOptions,
  },
  projects: [
    {
      // Sécurité de l'API (RLS, Storage, RPC, Auth) : supabase-js contre la passerelle.
      name: 'api',
      testDir: './e2e/api',
    },
    {
      // Routes /api/v1 (docs/API_V1.md) appelées en HTTP comme l'appli iPhone : serveur Next requis.
      name: 'v1',
      testDir: './e2e/v1',
    },
    {
      name: 'mobile',
      testDir: './e2e/ui',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'desktop',
      testDir: './e2e/ui',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer:
    apiOnly || process.env.E2E_BASE_URL
      ? undefined
      : {
          // Build existant uniquement (le build embarque les NEXT_PUBLIC_* de .env.e2e).
          command: 'npx next start -p 3000',
          url: BASE_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: { ...stackEnv, PORT: '3000' },
        },
});
