// Pages publiques (visiteur sans compte) : accueil, pages légales, 404 en français.
import { expect, test } from '@playwright/test';
import { collectPageErrors, expectNoHorizontalOverflow } from '../helpers/ui';

test.describe('visiteur', () => {
  test('accueil : titre, appel à l’action, pied de page légal', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await expect(page).toHaveTitle(/Entre-Deux/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Le pied de page mène aux pages obligatoires (LCEN, RGPD, DSA).
    const footer = page.getByRole('contentinfo');
    for (const name of [/mentions légales/i, /conditions/i, /confidentialité/i, /cookies/i, /signaler/i]) {
      await expect(footer.getByRole('link', { name }).first()).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test('accueil → connexion', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /(se connecter|connexion|rejoindre|commencer|créer)/i }).first().click();
    await expect(page).toHaveURL(/\/connexion/);
    await expect(page.getByLabel(/adresse e-mail/i)).toBeVisible();
    // OAuth : boutons présents (non testables en local).
    await expect(page.getByRole('button', { name: /google/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /apple/i })).toBeVisible();
  });

  for (const [url, heading] of [
    ['/mentions-legales', /mentions légales/i],
    ['/cgu', /conditions (générales )?d.utilisation/i],
    ['/confidentialite', /confidentialité/i],
    ['/cookies', /cookies/i],
    ['/regles', /règles/i],
  ] as const) {
    test(`page légale ${url}`, async ({ page }) => {
      const errors = collectPageErrors(page);
      const res = await page.goto(url);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
      await expectNoHorizontalOverflow(page);
      expect(errors).toEqual([]);
    });
  }

  test('/cgu#offres : la section « offres » existe et est atteinte', async ({ page }) => {
    await page.goto('/cgu#offres');
    const section = page.locator('#offres');
    await expect(section).toBeVisible();
    await expect(section).toBeInViewport();
  });

  test('404 en français', async ({ page }) => {
    const res = await page.goto('/cette-page-nexiste-pas');
    expect(res?.status()).toBe(404);
    await expect(page.getByText(/cette page n.existe pas/i)).toBeVisible();
    await expect(page).toHaveTitle(/introuvable/i);
    await expect(page.getByRole('link', { name: /accueil/i })).toBeVisible();
  });

  test('pages connectées : redirection vers /connexion', async ({ page }) => {
    await page.goto('/fil');
    await expect(page).toHaveURL(/\/connexion/);
  });
});
