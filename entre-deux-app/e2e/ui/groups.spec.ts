// Groupes : créer (public / privé), rejoindre un groupe public, demander à rejoindre un
// groupe privé puis acceptation par l'admin, poster dans le groupe.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createLoggedInUser } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow, toast, userPage } from '../helpers/ui';

async function createGroup(page: Page, name: string, visibility: 'Public' | 'Privé'): Promise<string> {
  await page.goto('/groupes');
  await page.getByRole('link', { name: /Créer/ }).first().click();
  await expect(page).toHaveURL(/\/groupes\/nouveau/);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('textbox', { name: /^Nom du groupe/ }).fill(name);
  await page.getByRole('radio', { name: new RegExp(`^${visibility}`) }).check();
  await page.getByRole('textbox', { name: /^Description/ }).fill('Un groupe de test pour s’entraider.');
  await page.getByRole('button', { name: 'Créer le groupe' }).click();
  await expect(page).toHaveURL(/\/groupes\/[a-z0-9-]+$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function postInGroup(page: Page, text: string) {
  const form = page.getByRole('form', { name: 'Publier dans le groupe' });
  await form.getByRole('textbox', { name: 'Ton post' }).click();
  await form.getByRole('textbox', { name: 'Ton post' }).fill(text);
  await form.getByRole('button', { name: 'Poster' }).click();
  await expect(toast(page, 'Post publié')).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: text })).toBeVisible();
}

test('groupe public : créer, rejoindre, poster', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser({ displayName: 'Alice Groupe' });
  const bob = await createLoggedInUser({ displayName: 'Bob Groupe' });
  const a = await userPage(browser, alice, testInfo);
  const b = await userPage(browser, bob, testInfo);
  const errors = collectPageErrors(a.page);
  const name = `Alternance BTP ${randomBytes(3).toString('hex')}`;
  const path = await createGroup(a.page, name, 'Public');
  await postInGroup(a.page, `Bienvenue dans ${name} !`);

  // Bob le trouve dans « Découvrir » et le rejoint.
  await b.page.goto(`/groupes?q=${encodeURIComponent(name)}`);
  await b.page.getByRole('link', { name: new RegExp(name) }).first().click();
  await expect(b.page).toHaveURL(new RegExp(`${path}$`));
  await expect(b.page.getByRole('article').filter({ hasText: `Bienvenue dans ${name} !` })).toBeVisible();
  await b.page.getByRole('button', { name: 'Rejoindre le groupe' }).click();
  await expect(toast(b.page, 'Tu as rejoint le groupe')).toBeVisible();
  await postInGroup(b.page, `Merci, content d’être là (${name})`);
  await expectNoHorizontalOverflow(b.page);

  // Alice voit le post de Bob au rechargement ; Bob apparaît dans les membres.
  await a.page.reload();
  await expect(a.page.getByRole('article').filter({ hasText: `Merci, content d’être là (${name})` })).toBeVisible();
  await a.page.goto(`${path}/membres`);
  await expect(a.page.getByText('Bob Groupe').first()).toBeVisible();
  expect(errors).toEqual([]);
  await a.context.close();
  await b.context.close();
});

test('groupe privé : demande d’adhésion, acceptation, poster', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser({ displayName: 'Alice Privé' });
  const carol = await createLoggedInUser({ displayName: 'Carol Privé' });
  const a = await userPage(browser, alice, testInfo);
  const c = await userPage(browser, carol, testInfo);
  const name = `Prépa entretiens ${randomBytes(3).toString('hex')}`;
  const path = await createGroup(a.page, name, 'Privé');
  const secret = `Liste des questions pièges (${name})`;
  await postInGroup(a.page, secret);

  // Carol (non membre) voit l'en-tête mais pas les posts, et demande à rejoindre.
  await c.page.goto(path);
  await expect(c.page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(c.page.getByText(secret)).toHaveCount(0);
  await c.page.getByRole('button', { name: 'Demander à rejoindre' }).click();
  await expect(toast(c.page, 'Demande envoyée')).toBeVisible();
  await expect(c.page.getByRole('button', { name: 'Annuler ma demande' })).toBeVisible();

  // Alice accepte dans l'onglet « Membres ».
  await a.page.goto(`${path}/membres`);
  await a.page.getByRole('button', { name: 'Accepter la demande de Carol Privé' }).click();
  await expect(a.page.getByRole('button', { name: 'Accepter la demande de Carol Privé' })).toHaveCount(0);

  // Carol voit désormais le fil du groupe et y publie.
  await c.page.reload();
  await expect(c.page.getByRole('article').filter({ hasText: secret })).toBeVisible();
  await postInGroup(c.page, `Merci pour l’accueil (${name})`);
  await a.page.goto(path);
  await expect(a.page.getByRole('article').filter({ hasText: `Merci pour l’accueil (${name})` })).toBeVisible();
  await a.context.close();
  await c.context.close();
});
