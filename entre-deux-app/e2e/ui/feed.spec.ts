// Fil : poster un texte puis une photo (vrai PNG), liker, commenter, supprimer ;
// filtres de catégorie et onglet « Amis ».
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { createLoggedInUser, makeFriends } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow, realPng, toast, userPage } from '../helpers/ui';

function tag(): string {
  return randomBytes(4).toString('hex');
}

async function compose(page: Page, text: string, opts: { category?: string; friendsOnly?: boolean } = {}) {
  const form = page.getByRole('form', { name: 'Publier un post' });
  await form.getByRole('textbox', { name: 'Ton post' }).click();
  await form.getByRole('textbox', { name: 'Ton post' }).fill(text);
  if (opts.category) await form.getByText(opts.category, { exact: true }).click();
  if (opts.friendsOnly) await form.getByLabel('Qui peut voir ton post ?').selectOption('friends');
  return form;
}

test('poster un texte, liker, commenter, supprimer', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser();
  const { context, page } = await userPage(browser, alice, testInfo);
  const errors = collectPageErrors(page);
  await page.goto('/fil');
  await expect(page.getByRole('heading', { level: 1, name: 'Fil' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const text = `Astuce QA ${tag()} : relancer un recruteur après 7 jours`;
  const form = await compose(page, text, { category: 'Astuce' });
  await form.getByRole('button', { name: 'Poster' }).click();
  await expect(toast(page, 'Post publié')).toBeVisible();
  const post = page.getByRole('article').filter({ hasText: text });
  await expect(post).toBeVisible();
  await expect(post.getByText('Astuce', { exact: true })).toBeVisible();
  // Le compositeur est vidé.
  await expect(form.getByRole('textbox', { name: 'Ton post' })).toHaveValue('');

  // J'aime (bascule), persistant après rechargement.
  const like = post.getByRole('button', { name: /^J.aime/ });
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveAccessibleName(/1 mention/);
  await page.waitForTimeout(500);
  await page.reload();
  const postAfter = page.getByRole('article').filter({ hasText: text });
  await expect(postAfter.getByRole('button', { name: /^J.aime/ })).toHaveAttribute('aria-pressed', 'true');

  // Commenter (page du post).
  await postAfter.getByRole('link', { name: /^Commenter/ }).click();
  await expect(page).toHaveURL(/\/post\/[0-9a-f-]{36}/);
  const comment = `Merci ! ${tag()}`;
  await page.getByRole('textbox', { name: 'Ton commentaire' }).fill(comment);
  await page.getByRole('button', { name: 'Commenter' }).click();
  await expect(page.getByRole('article', { name: /^Commentaire de/ }).filter({ hasText: comment })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('article', { name: /^Commentaire de/ }).filter({ hasText: comment })).toBeVisible();
  await expect(page.getByText(/1\s*commentaire/).first()).toBeVisible();

  // Supprimer le commentaire puis le post.
  const c = page.getByRole('article', { name: /^Commentaire de/ }).filter({ hasText: comment });
  await c.getByRole('button', { name: /^Options du commentaire/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer le commentaire' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer le commentaire' }).click();
  await expect(toast(page, 'Commentaire supprimé')).toBeVisible();
  await expect(c).toHaveCount(0);

  const detail = page.getByRole('article').filter({ hasText: text }).first();
  await detail.getByRole('button', { name: /^Options du post/ }).click();
  await page.getByRole('menuitem', { name: 'Supprimer le post' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Supprimer le post' }).click();
  await expect(toast(page, 'Post supprimé')).toBeVisible();
  await page.goto('/fil');
  await expect(page.getByRole('article').filter({ hasText: text })).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('poster une photo (vrai PNG)', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser();
  const { context, page } = await userPage(browser, alice, testInfo);
  const errors = collectPageErrors(page);
  await page.goto('/fil');
  const text = `Ma photo du salon ${tag()}`;
  const form = await compose(page, text, { category: 'Sortie' });
  await form.locator('input[type=file]').setInputFiles({ name: 'salon.png', mimeType: 'image/png', buffer: realPng(96, 3) });
  await expect(form.getByRole('list', { name: 'Médias à publier' }).getByRole('listitem')).toHaveCount(1);
  await form.getByRole('button', { name: 'Poster' }).click();
  await expect(toast(page, 'Post publié')).toBeVisible({ timeout: 20_000 });
  const post = page.getByRole('article').filter({ hasText: text });
  await expect(post).toBeVisible();
  const img = post.getByRole('img', { name: /^Photo de/ }).or(post.locator('img[src*="/storage/v1/"]')).first();
  await expect(img).toBeVisible();
  // L'image est vraiment chargée (URL signée valide), pas une image cassée.
  await expect
    .poll(() => img.evaluate((el) => (el instanceof HTMLImageElement ? el.naturalWidth : 1)), { timeout: 10_000 })
    .toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByRole('article').filter({ hasText: text }).locator('img').first()).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('catégories et onglet « Amis »', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser();
  const bob = await createLoggedInUser();
  const carol = await createLoggedInUser();
  await makeFriends(alice, bob);
  const t = tag();
  const bobMoral = `Coup de mou ${t} (bob, amis)`;
  const bobTip = `Astuce ${t} (bob, public)`;
  const carolDiscut = `Question ${t} (carol, public)`;
  for (const [u, body, category, visibility] of [
    [bob, bobMoral, 'moral', 'friends'],
    [bob, bobTip, 'tip', 'public'],
    [carol, carolDiscut, 'discut', 'public'],
  ] as const) {
    const { error } = await u.client.from('posts').insert({ author_id: u.id, body, category, visibility });
    expect(error).toBeNull();
  }

  const { context, page } = await userPage(browser, alice, testInfo);
  await page.goto('/fil');
  await expect(page.getByRole('article').filter({ hasText: bobMoral })).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: carolDiscut })).toBeVisible();

  // Filtre « Moral ».
  const filters = page.getByRole('navigation', { name: 'Filtrer par catégorie' });
  await filters.getByRole('link', { name: /Moral/ }).click();
  await expect(page).toHaveURL(/categorie=moral/);
  await expect(page.getByRole('article').filter({ hasText: bobMoral })).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: bobTip })).toHaveCount(0);
  await expect(page.getByRole('article').filter({ hasText: carolDiscut })).toHaveCount(0);

  // Onglet « Amis » : seulement les posts de Bob.
  await page.getByRole('navigation', { name: 'Choix du fil' }).getByRole('link', { name: 'Amis' }).click();
  await expect(page).toHaveURL(/onglet=amis/);
  await filters.getByRole('link', { name: /Tout/ }).first().click();
  await expect(page.getByRole('article').filter({ hasText: bobTip })).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: bobMoral })).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: carolDiscut })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  // Carol (non amie) ne voit pas le post « amis » de Bob.
  const carolPage = await userPage(browser, carol, testInfo);
  await carolPage.page.goto('/fil');
  await expect(carolPage.page.getByRole('article').filter({ hasText: bobTip })).toBeVisible();
  await expect(carolPage.page.getByRole('article').filter({ hasText: bobMoral })).toHaveCount(0);
  await carolPage.context.close();
  await context.close();
});

test('bouton « Poster » de la coquille ouvre le compositeur', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser();
  const { context, page } = await userPage(browser, alice, testInfo);
  await page.goto('/taff');
  await page.getByRole('link', { name: /^Poster/ }).first().click();
  await expect(page).toHaveURL(/\/fil\?compose=1/);
  await expect(page.getByRole('textbox', { name: 'Ton post' })).toBeFocused();
  await context.close();
});
