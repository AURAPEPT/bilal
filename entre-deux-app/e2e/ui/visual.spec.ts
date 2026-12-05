// Vérification visuelle : captures (deviceScaleFactor 1) des écrans principaux, en mobile
// et en desktop, à regarder à l'œil. Dossier : QA_SHOTS_DIR (défaut test-results/qa).
// Contrôles automatiques au passage : pas de débordement horizontal, pas d'erreur JS.
//   QA_SHOTS_DIR=/tmp/qa npx playwright test e2e/ui/visual.spec.ts
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createLoggedInUser } from '../helpers/users';
import { seedWorld, type World } from '../helpers/seed';
import { collectPageErrors, expectNoHorizontalOverflow, shotsDir, userPage } from '../helpers/ui';

test.use({ deviceScaleFactor: 1 });
test.describe.configure({ mode: 'serial' });

let world: World;
test.beforeAll(async () => {
  world = await seedWorld();
});

async function shot(page: Page, project: string, name: string, fullPage = false) {
  // Laisse finir les animations d'entrée (rise-in) et le chargement des images.
  await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotsDir(), `${project}-${name}.png`), fullPage, animations: 'disabled' });
}

/** Seconde capture en bas de page (pages longues : formulaires, pieds de page). */
async function scrolledShot(page: Page, project: string, name: string) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  if (height < 200) return;
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await shot(page, project, `${name}-bas`);
  await page.evaluate(() => window.scrollTo(0, 0));
}

test('visiteur : accueil, connexion, légal, signaler, 404', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);
  for (const [name, url] of [
    ['accueil', '/'],
    ['connexion', '/connexion'],
    ['cgu', '/cgu'],
    ['signaler', '/signaler'],
  ] as const) {
    await page.goto(url);
    await expectNoHorizontalOverflow(page);
    await shot(page, testInfo.project.name, name);
    await scrolledShot(page, testInfo.project.name, name);
  }
  expect(errors).toEqual([]);
  await page.goto('/nimporte-quoi'); // la 404 du document est attendue
  await expectNoHorizontalOverflow(page);
  await shot(page, testInfo.project.name, '404');
});

test('bienvenue (onboarding)', async ({ browser }, testInfo) => {
  const newbie = await createLoggedInUser({ onboard: false });
  const { context, page } = await userPage(browser, newbie, testInfo, { deviceScaleFactor: 1 });
  await page.goto('/bienvenue');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot(page, testInfo.project.name, 'bienvenue');
  await scrolledShot(page, testInfo.project.name, 'bienvenue');
  // Erreurs affichées (cases non cochées).
  await page.getByRole('button', { name: /c.est parti/i }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, testInfo.project.name, 'bienvenue-erreurs');
  await scrolledShot(page, testInfo.project.name, 'bienvenue-erreurs');
  await context.close();
});

test('membre : écrans principaux', async ({ browser }, testInfo) => {
  const { context, page } = await userPage(browser, world.alice, testInfo, { deviceScaleFactor: 1 });
  const errors = collectPageErrors(page);
  const p = testInfo.project.name;
  const screens: Array<[string, string]> = [
    ['fil', '/fil'],
    ['fil-compose', '/fil?compose=1'],
    ['post', `/post/${world.postId}`],
    ['taff', '/taff'],
    ['taff-detail', `/taff/${world.offerId}`],
    ['taff-nouveau', '/taff/nouveau'],
    ['messages', '/messages'],
    ['groupes', '/groupes'],
    ['groupe', `/groupes/${world.groupSlug}`],
    ['groupe-nouveau', '/groupes/nouveau'],
    ['amis', '/amis'],
    ['profil', `/u/${world.bob.username}`],
    ['notifications', '/notifications'],
    ['parametres', '/parametres'],
    ['moderation', '/moderation'],
  ];
  for (const [name, url] of screens) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, p, name);
    await scrolledShot(page, p, name);
  }

  // Conversation : écran plein, puis « clavier ouvert » (hauteur réduite, champ focalisé).
  await page.goto(`/messages/${world.conversationId}`);
  await expect(page.getByRole('textbox', { name: 'Ton message' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot(page, p, 'conversation', false);
  if (p === 'mobile') {
    await page.setViewportSize({ width: 390, height: 500 });
    const box = page.getByRole('textbox', { name: 'Ton message' });
    await box.focus();
    await box.fill('Je suis devant la mairie, tu es où ?');
    await expect(box).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Envoyer' })).toBeInViewport();
    await shot(page, p, 'conversation-clavier', false);
    await page.setViewportSize({ width: 390, height: 844 });
  }

  // Menus et dialogues.
  await page.goto('/fil');
  await page.getByRole('button', { name: /^Options du post/ }).first().click();
  await shot(page, p, 'fil-menu', false);
  await page.keyboard.press('Escape');
  const own = page.getByRole('article').filter({ hasText: 'salon de l’alternance' });
  if (await own.count()) {
    await own.getByRole('button', { name: /^Options du post/ }).click();
    await page.getByRole('menuitem', { name: 'Supprimer le post' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await shot(page, p, 'dialogue-suppression', false);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Garder le post' }).click();
  }
  await page.goto(`/post/${world.postId}`);
  await page.getByRole('button', { name: /^Options du post/ }).first().click();
  await page.getByRole('menuitem', { name: 'Signaler le post' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shot(page, p, 'dialogue-signalement', false);

  // Thème clair forcé (cookie ed-theme) : contrôle des contrastes à l'œil.
  await context.addCookies([{ name: 'ed-theme', value: 'light', url: testInfo.project.use.baseURL! }]);
  await page.goto('/fil');
  await shot(page, p, 'fil-clair', false);
  await context.addCookies([{ name: 'ed-theme', value: 'dark', url: testInfo.project.use.baseURL! }]);
  await page.goto('/fil');
  await shot(page, p, 'fil-sombre', false);
  await page.goto(`/taff/${world.offerId}`);
  await shot(page, p, 'taff-detail-sombre', false);

  expect(errors).toEqual([]);
  await context.close();
});
