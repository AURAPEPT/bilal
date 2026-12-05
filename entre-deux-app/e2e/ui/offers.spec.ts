// Bons plans taff (CONFORMITE D2) : champs obligatoires, case de certification non
// pré-cochée, encarts règles / anti-arnaque, date de publication, détail, intérêt.
import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createLoggedInUser } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow, userPage } from '../helpers/ui';

const CERTIFY = /Je certifie que cette offre est réelle et exacte/;

test('publier une offre : validations, encarts, date, détail, intérêt', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser();
  const bob = await createLoggedInUser();
  const { context, page } = await userPage(browser, alice, testInfo);
  const errors = collectPageErrors(page);

  await page.goto('/taff');
  // Encart sécurité permanent sur /taff.
  await expect(page.getByText(/Un vrai employeur ne te demandera jamais d.argent/).first()).toBeVisible();
  await page.getByRole('link', { name: /Publier/ }).first().click();
  await expect(page).toHaveURL(/\/taff\/nouveau/);
  await expectNoHorizontalOverflow(page);

  // Encart des règles au-dessus du formulaire + lien vers /cgu#offres.
  await expect(page.getByText(/Une offre doit être réelle et à jour/)).toBeVisible();
  await expect(page.getByRole('link', { name: /règles des offres/i })).toHaveAttribute('href', '/cgu#offres');

  // Le formulaire (l'ancienne page /taff peut rester montée, masquée, par le routeur).
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Publier le bon plan' }) });
  const certify = form.getByRole('checkbox', { name: CERTIFY });
  await expect(certify).not.toBeChecked();

  // Formulaire vide : erreurs sur les champs obligatoires, aucune publication.
  const submit = form.getByRole('button', { name: 'Publier le bon plan' });
  await submit.click();
  await expect(page).toHaveURL(/\/taff\/nouveau/);
  for (const label of ['Type de contrat', 'Intitulé du poste', 'Employeur', 'Ville du poste', 'Description']) {
    await expect(form.getByLabel(label).first(), label).toHaveAttribute('aria-invalid', 'true');
  }
  await expect(certify).toHaveAttribute('aria-invalid', 'true');

  // Remplissage complet, sans la case : toujours refusé.
  const title = `Préparateur de commandes ${randomBytes(3).toString('hex')}`;
  await form.getByLabel('Type de contrat').selectOption('cdd');
  await form.getByLabel('Intitulé du poste').fill(title);
  await form.getByLabel('Employeur').fill('Entrepôt du Rhône');
  await form.getByLabel('Ville du poste').fill('Lyon');
  await form.getByLabel(/Salaire/).fill('11,88 €/h brut');
  await form.getByLabel('Description').fill('Préparation de commandes en équipe du matin, 35 h. Débutant·es bienvenu·es.');
  await form.getByLabel(/Comment postuler/).fill('recrutement@entrepot-rhone.example');
  await submit.click();
  await expect(certify).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Coche la case pour certifier ton offre avant de la publier.')).toBeVisible();
  await expect(page).toHaveURL(/\/taff\/nouveau/);
  // Les champs saisis sont conservés après l'erreur.
  await expect(form.getByLabel('Intitulé du poste')).toHaveValue(title);

  // Intérim : libellé « Agence d'intérim ».
  await form.getByLabel('Type de contrat').selectOption('interim');
  await expect(form.getByLabel(/Agence d.intérim/)).toBeVisible();
  await form.getByLabel('Type de contrat').selectOption('cdd');

  // Avertissement non bloquant (critère d'âge).
  await form.getByLabel('Description').fill('Préparation de commandes, 25 ans maximum, équipe du matin.');
  await expect(page.getByText('À vérifier avant de publier')).toBeVisible();
  await form.getByLabel('Description').fill('Préparation de commandes en équipe du matin, 35 h. Débutant·es bienvenu·es.');

  await certify.check();
  await submit.click();
  await expect(page).toHaveURL(/\/taff\?publiee=1/);
  await expect(page.getByRole('status').filter({ hasText: 'Ton bon plan est publié' })).toBeVisible();
  const card = page.getByRole('article', { name: title });
  await expect(card).toBeVisible();
  await expect(card.getByText('CDD', { exact: true })).toBeVisible();
  await expect(card.getByText('Entrepôt du Rhône')).toBeVisible();
  await expect(card.getByText(/^Publiée le/)).toBeVisible();
  await expect(card.getByText(/L.offre disparaît automatiquement le/)).toBeVisible();
  await expect(card.getByText('Ton offre')).toBeVisible();
  expect(errors).toEqual([]);

  // Bob : détail, encart sécurité + signalement, intérêt (persistant).
  const b = await userPage(browser, bob, testInfo);
  await b.page.goto('/taff');
  await b.page.getByRole('link', { name: title }).click();
  await expect(b.page).toHaveURL(/\/taff\/[0-9a-f-]{36}$/);
  await expect(b.page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(b.page.getByText(/Un vrai employeur ne te demandera jamais d.argent/).first()).toBeVisible();
  const detail = b.page.getByRole('article', { name: title });
  await expect(detail.getByText(/^Publiée le/)).toBeVisible();
  await expectNoHorizontalOverflow(b.page);
  const interest = detail.getByRole('button', { name: /intéressé·e/i });
  await expect(interest).toHaveAttribute('aria-pressed', 'false');
  await interest.click();
  await expect(interest).toHaveAttribute('aria-pressed', 'true');
  await expect(detail.getByText('1 personne intéressée')).toBeVisible();
  await b.page.waitForTimeout(500);
  await b.page.reload();
  await expect(b.page.getByRole('article', { name: title }).getByRole('button', { name: /intéressé·e/i })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Alice voit le compteur.
  await page.goto('/taff');
  await expect(page.getByRole('article', { name: title }).getByText('1 personne intéressée')).toBeVisible();

  // Suppression par l'autrice.
  await page.getByRole('article', { name: title }).getByRole('button', { name: /^Options de l.offre/ }).click();
  await page.getByRole('menuitem', { name: /Supprimer l.offre/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /Supprimer/ }).click();
  await expect(page.getByRole('article', { name: title })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('article', { name: title })).toHaveCount(0);

  await b.context.close();
  await context.close();
});
