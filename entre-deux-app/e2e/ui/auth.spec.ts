// Connexion par lien magique (100 % interface) → /bienvenue (D1) → /fil.
import { expect, test } from '@playwright/test';
import { latestEmail, openMagicLink } from '../helpers/browser';
import { uniqueEmail, uniqueUsername } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow } from '../helpers/ui';

test('lien magique → bienvenue (cases âge + CGU obligatoires) → fil', async ({ page }) => {
  const errors = collectPageErrors(page);
  const email = uniqueEmail('ui');

  await page.goto('/connexion');
  const before = (await latestEmail(email))?.id ?? null;
  await page.getByLabel(/adresse e-mail/i).fill(email);
  await page.getByRole('button', { name: /recevoir un lien/i }).click();
  await expect(page.getByRole('heading', { name: /vérifie ta boîte mail/i })).toBeVisible();

  await openMagicLink(page, email, before);
  await expect(page).toHaveURL(/\/bienvenue/);
  await expectNoHorizontalOverflow(page);

  // D1 : deux cases distinctes, jamais pré-cochées.
  const age = page.getByRole('checkbox', { name: /15 ans ou plus/i });
  const terms = page.getByRole('checkbox', { name: /j.ai lu et j.accepte/i });
  await expect(age).not.toBeChecked();
  await expect(terms).not.toBeChecked();

  const username = uniqueUsername('ui');
  await page.getByLabel('Ton nom').fill('Camille Test');
  await page.getByLabel('Pseudo').fill(username);
  const submit = page.getByRole('button', { name: /c.est parti/i });

  // Sans aucune case : refus, avec l'erreur d'âge (texte CONFORMITE D1).
  await submit.click();
  await expect(page.getByText('Entre-Deux est réservé aux 15 ans et plus.').first()).toBeVisible();
  await expect(page).toHaveURL(/\/bienvenue/);

  // Âge seul : la case CGU reste obligatoire.
  await age.check();
  await submit.click();
  await expect(terms).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/bienvenue/);

  // CGU seules : l'âge reste obligatoire.
  await age.uncheck();
  await terms.check();
  await submit.click();
  await expect(age).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/bienvenue/);

  await age.check();
  await expect(terms).toBeChecked();
  await submit.click();
  await expect(page).toHaveURL(/\/fil/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test('connexion : adresse invalide refusée en français', async ({ page }) => {
  await page.goto('/connexion');
  await page.getByLabel(/adresse e-mail/i).fill('pas-une-adresse');
  await page.getByRole('button', { name: /recevoir un lien/i }).click();
  await expect(page.getByLabel(/adresse e-mail/i)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('heading', { name: /vérifie ta boîte mail/i })).toHaveCount(0);
});

test('déconnexion', async ({ page }) => {
  const email = uniqueEmail('ui');
  await page.goto('/connexion');
  const before = (await latestEmail(email))?.id ?? null;
  await page.getByLabel(/adresse e-mail/i).fill(email);
  await page.getByRole('button', { name: /recevoir un lien/i }).click();
  await expect(page.getByRole('heading', { name: /vérifie ta boîte mail/i })).toBeVisible();
  await openMagicLink(page, email, before);
  await expect(page).toHaveURL(/\/bienvenue/);
  // /bienvenue permet de se déconnecter (sinon impasse si on ne veut pas accepter).
  const logout = page.getByRole('button', { name: /déconnecter|déconnexion/i });
  await expect(logout).toBeVisible();
  await logout.click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/fil');
  await expect(page).toHaveURL(/\/connexion/);
});
