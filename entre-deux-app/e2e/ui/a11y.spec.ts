// Accessibilité : axe-core (WCAG 2.1 A/AA) sur les pages principales, en mobile et desktop.
// Échec sur toute violation « serious » ou « critical » ; les autres sont listées en annotation.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { createLoggedInUser } from '../helpers/users';
import { seedWorld, type World } from '../helpers/seed';
import { userPage } from '../helpers/ui';

let world: World;
test.beforeAll(async () => {
  world = await seedWorld();
});

async function audit(page: Page, testInfo: TestInfo, label: string): Promise<string[]> {
  await page.waitForLoadState('load');
  // Animations d'entrée terminées (opacité finale), sinon contrastes faussés.
  await page.waitForTimeout(600);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const minor = violations.filter((v) => !blocking.includes(v));
  if (minor.length > 0) {
    testInfo.annotations.push({
      type: 'axe (mineur)',
      description: `${label} : ${minor.map((v) => `${v.id} ×${v.nodes.length}`).join(', ')}`,
    });
  }
  return blocking.map(
    (v) =>
      `${label} — ${v.impact} ${v.id} : ${v.help}\n` +
      v.nodes
        .slice(0, 5)
        .map((n) => `    ${n.target.join(' ')} ${n.failureSummary?.split('\n').slice(1, 2).join(' ') ?? ''}`)
        .join('\n'),
  );
}

for (const theme of ['light', 'dark'] as const) {
  test(`pages publiques (thème ${theme})`, async ({ page, context }, testInfo) => {
    await context.addCookies([{ name: 'ed-theme', value: theme, url: testInfo.project.use.baseURL! }]);
    const problems: string[] = [];
    for (const url of ['/', '/connexion', '/mentions-legales', '/cgu', '/confidentialite', '/cookies', '/regles', '/signaler', '/introuvable']) {
      await page.goto(url);
      problems.push(...(await audit(page, testInfo, url)));
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  const memberPages = (w: World) => [
    ['/fil', '/fil?compose=1', `/post/${w.postId}`, '/taff', `/taff/${w.offerId}`, '/taff/nouveau'],
    ['/messages', `/messages/${w.conversationId}`, '/groupes', `/groupes/${w.groupSlug}`, `/groupes/${w.groupSlug}/membres`, '/groupes/nouveau'],
    ['/amis', '/amis?onglet=trouver', `/u/${w.bob.username}`, '/notifications', '/parametres', '/moderation'],
  ];
  for (const chunk of [0, 1, 2]) {
    test(`pages membres ${chunk + 1}/3 (thème ${theme})`, async ({ browser }, testInfo) => {
      test.setTimeout(150_000);
      const { context, page } = await userPage(browser, world.alice, testInfo);
      await context.addCookies([{ name: 'ed-theme', value: theme, url: testInfo.project.use.baseURL! }]);
      const problems: string[] = [];
      for (const url of memberPages(world)[chunk]) {
        await page.goto(url);
        problems.push(...(await audit(page, testInfo, url)));
      }
      if (chunk === 0) {
        // Menu et dialogue de signalement ouverts.
        await page.goto(`/post/${world.postId}`);
        await page.getByRole('button', { name: /^Options du post/ }).first().click();
        problems.push(...(await audit(page, testInfo, 'menu du post')));
        await page.getByRole('menuitem', { name: 'Signaler le post' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        problems.push(...(await audit(page, testInfo, 'dialogue de signalement')));
      }
      expect(problems, problems.join('\n')).toEqual([]);
      await context.close();
    });
  }
}

test('bienvenue (onboarding)', async ({ browser }, testInfo) => {
  const newbie = await createLoggedInUser({ onboard: false });
  const { context, page } = await userPage(browser, newbie, testInfo);
  await page.goto('/bienvenue');
  const problems = await audit(page, testInfo, '/bienvenue');
  await page.getByRole('button', { name: /c.est parti/i }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  problems.push(...(await audit(page, testInfo, '/bienvenue (erreurs)')));
  expect(problems, problems.join('\n')).toEqual([]);
  await context.close();
});
