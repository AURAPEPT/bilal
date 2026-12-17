// Deux utilisateurs : demande d'ami, acceptation, message privé avec photo (vu au
// rechargement : pas de Realtime en local), blocage puis déblocage dans /parametres.
import { expect, test, type Page } from '@playwright/test';
import { createLoggedInUser } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow, realPng, toast, userPage } from '../helpers/ui';

/** Fil d'une conversation : messages chargés + nouveaux messages (journal aria-live). */
function thread(page: Page) {
  return page.getByRole('list', { name: 'Messages' }).or(page.getByRole('log', { name: 'Nouveaux messages' }));
}

test('ami·es, message privé avec photo, bloquer / débloquer', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser({ displayName: 'Alice QA' });
  const bob = await createLoggedInUser({ displayName: 'Bob QA' });
  const a = await userPage(browser, alice, testInfo);
  const b = await userPage(browser, bob, testInfo);
  const aErrors = collectPageErrors(a.page);
  const bErrors = collectPageErrors(b.page);

  // 1. Alice trouve Bob (onglet « Trouver ») et lui envoie une demande depuis son profil.
  await a.page.goto(`/amis?onglet=trouver&q=${bob.username}`);
  await a.page.getByRole('link', { name: /Bob QA/ }).first().click();
  await expect(a.page).toHaveURL(new RegExp(`/u/${bob.username}$`));
  await expect(a.page.getByRole('heading', { level: 1, name: /Bob QA/ })).toBeVisible();
  await expectNoHorizontalOverflow(a.page);
  await a.page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(toast(a.page, 'Demande envoyée')).toBeVisible();
  await expect(a.page.getByRole('button', { name: /Demande envoyée à Bob QA/ })).toBeVisible();

  // 2. Bob accepte dans /amis (onglet « Reçues »).
  await b.page.goto('/amis?onglet=demandes');
  const request = b.page.getByRole('listitem').filter({ hasText: 'Alice QA' });
  await expect(request).toBeVisible();
  await request.getByRole('button', { name: 'Accepter' }).click();
  await expect(toast(b.page, /vous êtes ami·es/)).toBeVisible();
  await b.page.goto('/amis');
  await expect(b.page.getByRole('listitem').filter({ hasText: 'Alice QA' })).toBeVisible();

  // 3. Alice écrit à Bob, avec une photo.
  await a.page.goto(`/u/${bob.username}`);
  await a.page.getByRole('button', { name: 'Message', exact: true }).click();
  await expect(a.page).toHaveURL(/\/messages\/[0-9a-f-]{36}/, { timeout: 15_000 });
  const conversationUrl = a.page.url();
  const box = a.page.getByRole('textbox', { name: 'Ton message' });
  await box.fill('Salut Bob ! Tu vas au job dating jeudi ?');
  await a.page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(thread(a.page).getByText('Salut Bob ! Tu vas au job dating jeudi ?')).toBeVisible();
  await a.page.locator('input[type=file]').setInputFiles({ name: 'affiche.png', mimeType: 'image/png', buffer: realPng(80, 9) });
  await expect(a.page.getByRole('button', { name: 'Retirer la photo' })).toBeVisible();
  await box.fill('Voilà l’affiche');
  await a.page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(thread(a.page).getByText('Voilà l’affiche')).toBeVisible();
  await expect(a.page.getByRole('button', { name: 'Retirer la photo' })).toHaveCount(0, { timeout: 15_000 });
  await expect(thread(a.page).getByText('Envoi…')).toHaveCount(0, { timeout: 15_000 });
  await expect(thread(a.page).getByText(/Pas envoyé/)).toHaveCount(0);
  // Le champ occupe toute la largeur disponible (régression : il se réduisait au texte indicatif).
  const composer = await box.boundingBox();
  const viewport = a.page.viewportSize()!;
  expect(composer!.width).toBeGreaterThan(Math.min(viewport.width, 700) * 0.5);

  // 4. Bob recharge sa messagerie : conversation, texte et photo.
  await b.page.goto('/messages');
  await expect(b.page.getByRole('link', { name: /Alice QA/ }).first()).toBeVisible();
  await b.page.goto(conversationUrl.replace(/^https?:\/\/[^/]+/, ''));
  await expect(thread(b.page).getByText('Salut Bob ! Tu vas au job dating jeudi ?')).toBeVisible();
  await expect(thread(b.page).getByText('Voilà l’affiche')).toBeVisible();
  const photo = b.page.getByRole('button', { name: /Agrandir la photo/ }).locator('img').first();
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 10_000 }).toBeGreaterThan(0);
  await expectNoHorizontalOverflow(b.page);
  // Réponse de Bob, vue par Alice au rechargement.
  await b.page.getByRole('textbox', { name: 'Ton message' }).fill('Oui, on y va ensemble !');
  await b.page.getByRole('button', { name: 'Envoyer' }).click();
  await expect(thread(b.page).getByText('Oui, on y va ensemble !')).toBeVisible();
  // Envoi optimiste : attendre la confirmation du serveur avant de recharger chez Alice.
  await expect(thread(b.page).getByText('Envoi…')).toHaveCount(0, { timeout: 15_000 });
  await expect(thread(b.page).getByText(/Pas envoyé/)).toHaveCount(0);
  await a.page.reload();
  await expect(thread(a.page).getByText('Oui, on y va ensemble !')).toBeVisible();

  // 5. Bob bloque Alice depuis son profil, puis la débloque dans /parametres.
  await b.page.goto(`/u/${alice.username}`);
  await b.page.getByRole('button', { name: /Alice QA fait partie de tes amis/ }).click();
  await b.page.getByRole('menuitem', { name: 'Bloquer Alice QA' }).click();
  await b.page.getByRole('alertdialog').getByRole('button', { name: 'Bloquer Alice QA' }).click();
  await expect(toast(b.page, /bloqué/)).toBeVisible();
  // Alice ne voit plus le profil de Bob (404 identique).
  await a.page.goto(`/u/${bob.username}`);
  await expect(a.page.getByRole('heading', { level: 1, name: /Bob QA/ })).toHaveCount(0);

  await b.page.goto('/parametres');
  const unblock = b.page.getByRole('button', { name: new RegExp(`Débloquer Alice QA \\(@${alice.username}\\)`) });
  await expect(unblock).toBeVisible();
  // Pseudo + date non coupés : la page débordait en largeur sur mobile (grille sans grid-cols-1).
  await expectNoHorizontalOverflow(b.page);
  await unblock.click();
  await expect(unblock).toHaveCount(0);
  await b.page.reload();
  await expect(b.page.getByRole('button', { name: /Débloquer Alice QA/ })).toHaveCount(0);
  await a.page.goto(`/u/${bob.username}`);
  await expect(a.page.getByRole('heading', { level: 1, name: /Bob QA/ })).toBeVisible();

  expect(aErrors).toEqual([]);
  expect(bErrors).toEqual([]);
  await a.context.close();
  await b.context.close();
});
