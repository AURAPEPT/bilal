// /parametres : export JSON (RGPD art. 15/20), suppression du compte.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { serviceClient } from '../helpers/supabase';
import { createLoggedInUser } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow, userPage } from '../helpers/ui';

test('export JSON puis suppression du compte', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser({ displayName: 'Alice Départ' });
  const body = `Mon dernier post avant de partir ${Date.now()}`;
  await alice.client.from('posts').insert({ author_id: alice.id, body, category: 'moral', visibility: 'public' });

  const { context, page } = await userPage(browser, alice, testInfo);
  const errors = collectPageErrors(page);
  await page.goto('/parametres');
  await expect(page.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // Export : fichier JSON téléchargé, contenant le profil et le post.
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Télécharger mes données' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  const json = JSON.parse(await readFile((await download.path())!, 'utf8'));
  const text = JSON.stringify(json);
  expect(text).toContain(alice.username!);
  expect(text).toContain(body);

  // Suppression : le pseudo doit être retapé.
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await expect(dialog.getByText(`Tape ${alice.username} pour confirmer.`)).toBeVisible();
  await dialog.getByRole('textbox', { name: /Pour confirmer, tape ton pseudo/ }).fill(alice.username!);
  await dialog.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 20_000 });

  // Session fermée, compte et contenus effacés.
  await page.goto('/fil');
  await expect(page).toHaveURL(/\/connexion/);
  const admin = serviceClient();
  const { data: profile } = await admin.from('profiles').select('id').eq('id', alice.id).maybeSingle();
  expect(profile).toBeNull();
  const { data: posts } = await admin.from('posts').select('id').eq('author_id', alice.id);
  expect(posts ?? []).toHaveLength(0);
  const { data: authUser } = await admin.auth.admin.getUserById(alice.id);
  expect(authUser?.user ?? null).toBeNull();
  expect(errors).toEqual([]);
  await context.close();
});
