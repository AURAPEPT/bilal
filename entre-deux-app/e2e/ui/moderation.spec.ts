// Signalements et modération (CONFORMITE D3, DSA art. 16-17) :
//  - signalement d'un post depuis l'application ;
//  - formulaire public /signaler (nom / e-mail obligatoires sauf « abus sexuel sur
//    mineur », accusé de réception dans le puits SMTP) ;
//  - un modérateur (inséré dans public.moderators via service_role) décide dans /admin
//    avec exposé des motifs ; la personne visée est notifiée et voit la décision dans /moderation.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { latestEmail, waitForEmail } from '../helpers/mail';
import { serviceClient } from '../helpers/supabase';
import { createLoggedInUser, uniqueEmail } from '../helpers/users';
import { collectPageErrors, expectNoHorizontalOverflow, toast, userPage } from '../helpers/ui';

/**
 * /signaler est limité à 5 envois par connexion et par 24 h (empreinte de l'IP, lue dans
 * x-forwarded-for puis x-real-ip) : une IP fictive par test pour pouvoir relancer la suite.
 * En local, `next start` garde un x-forwarded-for déjà présent (sur Vercel, il est réécrit).
 */
async function freshConnection(page: Page) {
  const octet = () => randomBytes(1)[0];
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.${octet()}.${octet()}.${octet()}` });
}

test('formulaire public /signaler : champs obligatoires, exception mineurs, accusé de réception', async ({ page }) => {
  const errors = collectPageErrors(page);
  await freshConnection(page);
  await page.goto('/signaler');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText(/17 ou 112/).first()).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Envoyer le signalement' }) });
  const name = form.getByRole('textbox', { name: /^Ton nom/ });
  const email = form.getByRole('textbox', { name: /^Ton e-mail/ });
  const goodFaith = form.getByRole('checkbox', { name: /Je déclare de bonne foi/ });
  await expect(goodFaith).not.toBeChecked();

  const url = form.getByRole('textbox', { name: /^Adresse exacte du contenu/ });
  const details = form.getByRole('textbox', { name: /^Pourquoi ce contenu est-il illégal/ });
  const submit = form.getByRole('button', { name: 'Envoyer le signalement' });

  // Envoi vide (après le délai anti-robot de 4 s) : erreurs sur les champs obligatoires.
  await page.waitForTimeout(4_500);
  await submit.click();
  await expect(page).toHaveURL(/\/signaler$/);
  for (const field of [url, details, goodFaith]) {
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  }

  // Motif « Arnaque » sans nom ni e-mail : refusé (obligatoires hors abus sexuel sur mineur).
  await form.getByRole('combobox', { name: /^Motif/ }).selectOption({ label: 'Arnaque, fausse offre d’emploi' });
  await url.fill('/taff/00000000-0000-4000-8000-000000000000');
  await details.fill('Cette offre demande 50 € de frais de dossier avant l’entretien (art. L5321-3 du code du travail).');
  await goodFaith.check();
  await submit.click();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/signaler$/);

  // Motif « Abus sexuel sur mineur » : nom et e-mail deviennent facultatifs.
  await form.getByRole('combobox', { name: /^Motif/ }).selectOption({ label: 'Abus sexuel sur mineur' });
  await expect(name).not.toHaveAttribute('required', '');
  await expect(form.getByText('(facultatif)').first()).toBeVisible();
  // Retour à un autre motif : de nouveau obligatoires.
  await form.getByRole('combobox', { name: /^Motif/ }).selectOption({ label: 'Arnaque, fausse offre d’emploi' });
  await expect(name).toHaveAttribute('required', '');

  // Signalement complet avec e-mail → page de confirmation + accusé de réception.
  const reporter = uniqueEmail('notice');
  const before = (await latestEmail(reporter))?.id ?? null;
  await name.fill('Sam Témoin');
  await email.fill(reporter);
  if (!(await goodFaith.isChecked())) await goodFaith.check();
  await submit.click();
  await expect(page).toHaveURL(/\/signaler\/envoye\?ref=/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Signalement envoyé' })).toBeVisible();
  const mail = await waitForEmail(reporter, { afterId: before });
  expect(mail.subject).toMatch(/signalement/i);
  expect(mail.text).toMatch(/Arnaque/i);
  expect(errors).toEqual([]);
});

test('formulaire public /signaler : abus sexuel sur mineur sans nom ni e-mail', async ({ page }) => {
  await freshConnection(page);
  await page.goto('/signaler');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Envoyer le signalement' }) });
  await form.getByRole('combobox', { name: /^Motif/ }).selectOption({ label: 'Abus sexuel sur mineur' });
  await form.getByRole('textbox', { name: /^Adresse exacte du contenu/ }).fill('/post/00000000-0000-4000-8000-000000000000');
  await form.getByRole('textbox', { name: /^Pourquoi ce contenu est-il illégal/ }).fill('Image sexuelle d’un enfant (test QA).');
  await form.getByRole('checkbox', { name: /Je déclare de bonne foi/ }).check();
  await page.waitForTimeout(4_500);
  await form.getByRole('button', { name: 'Envoyer le signalement' }).click();
  await expect(page).toHaveURL(/\/signaler\/envoye\?ref=/, { timeout: 15_000 });
});

test('signaler un post, décision du modérateur avec exposé des motifs, /moderation', async ({ browser }, testInfo) => {
  const alice = await createLoggedInUser({ displayName: 'Alice Visée' });
  const bob = await createLoggedInUser({ displayName: 'Bob Signale' });
  const mod = await createLoggedInUser({ displayName: 'Modo QA' });
  const { error: modError } = await serviceClient().from('moderators').insert({ user_id: mod.id });
  expect(modError).toBeNull();

  const text = `Envoie-moi 30 € pour obtenir l’entretien ${randomBytes(3).toString('hex')}`;
  const { error } = await alice.client
    .from('posts')
    .insert({ author_id: alice.id, body: text, category: 'tip', visibility: 'public' });
  expect(error).toBeNull();

  // Bob signale le post depuis le fil.
  const b = await userPage(browser, bob, testInfo);
  await b.page.goto('/fil');
  const post = b.page.getByRole('article').filter({ hasText: text });
  await post.getByRole('button', { name: /^Options du post/ }).click();
  await b.page.getByRole('menuitem', { name: 'Signaler le post' }).click();
  const dialog = b.page.getByRole('dialog');
  await expect(dialog.getByText('En signalant, tu déclares de bonne foi que ton signalement est exact.')).toBeVisible();
  await dialog.getByRole('radio', { name: /Arnaque ou fausse offre/ }).check();
  await dialog.getByRole('textbox', { name: /Détails/ }).fill('Demande d’argent pour un entretien.');
  await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
  await expect(toast(b.page, 'Signalement envoyé')).toBeVisible();

  // Bob retrouve son signalement dans /moderation.
  await b.page.goto('/moderation');
  await expect(b.page.getByText(/Arnaque/).first()).toBeVisible();

  // Le modérateur décide dans /admin.
  const m = await userPage(browser, mod, testInfo);
  const errors = collectPageErrors(m.page);
  await m.page.goto('/admin');
  await expect(m.page.getByRole('heading', { level: 1 })).toBeVisible();
  const card = m.page.getByRole('article').filter({ hasText: text });
  await expect(card).toBeVisible();
  await card.getByText('Prendre une décision').click();
  await card.getByRole('radio', { name: /^Retirer le contenu/ }).first().check();
  await card.getByRole('radio', { name: /^Règles d.Entre-Deux/ }).check();
  await card.getByRole('textbox', { name: /^Référence/ }).fill('Règles de la communauté, rubrique « Arnaques »');
  await card.getByRole('textbox', { name: /^Faits constatés/ }).fill('Le post demande 30 € pour obtenir un entretien.');
  const statement = card.getByRole('textbox', { name: /^Exposé des motifs/ });
  await expect(statement).not.toHaveValue('');
  await expect(statement).toHaveValue(/Décision/);
  await card.getByRole('button', { name: 'Valider la décision' }).click();
  await m.page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click();
  await expect(toast(m.page, 'Décision enregistrée')).toBeVisible({ timeout: 15_000 });
  await expectNoHorizontalOverflow(m.page);
  expect(errors).toEqual([]);

  // Le post a disparu du fil.
  await b.page.goto('/fil');
  await expect(b.page.getByRole('article').filter({ hasText: text })).toHaveCount(0);

  // Alice est notifiée et voit la décision motivée dans /moderation.
  const a = await userPage(browser, alice, testInfo);
  await a.page.goto('/notifications');
  const notif = a.page.getByRole('link', { name: /modération|décision/i }).first();
  await expect(notif).toBeVisible();
  await notif.click();
  await expect(a.page).toHaveURL(/\/moderation/);
  await expect(a.page.getByText('Exposé des motifs').first()).toBeVisible();
  await expect(a.page.getByText(/Règles de la communauté, rubrique « Arnaques »/).first()).toBeVisible();
  await expect(a.page.getByText(/arcom/i).first()).toBeVisible();
  await expectNoHorizontalOverflow(a.page);

  await serviceClient().from('moderators').delete().eq('user_id', mod.id);
  await a.context.close();
  await b.context.close();
  await m.context.close();
});
