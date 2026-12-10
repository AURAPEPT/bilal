// POST /api/v1/account/delete (docs/API_V1.md §3) : pseudo de confirmation, suppression
// définitive (profil, fichiers orphelins, registre), jeton inutilisable ensuite.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiVerifyMedia, callV1 } from '../helpers/media';
import { serviceClient, tinyPng } from '../helpers/supabase';
import { createLoggedInUser } from '../helpers/users';

test('mauvais pseudo → 403 ; bon pseudo → compte supprimé', async () => {
  const user = await createLoggedInUser();
  const token = user.session.access_token;

  // Une photo vérifiée et publiée : elle doit disparaître avec le compte.
  const path = `${user.id}/${randomUUID()}.png`;
  expect((await user.client.storage.from('post-media').upload(path, tinyPng(), { contentType: 'image/png' })).error).toBeNull();
  expect((await apiVerifyMedia(user, 'post-media', [path], ['image'])).status).toBe(200);
  const { data: post } = await user.client.from('posts').insert({ body: 'Bientôt supprimé', category: 'moral' }).select('id').single();
  expect((await user.client.from('post_media').insert({ post_id: post!.id, path, kind: 'image' })).error).toBeNull();

  const wrong = await callV1('account/delete', { token, body: { confirmation: 'pas_mon_pseudo' } });
  expect(wrong.status).toBe(403);
  expect(wrong.json).toMatchObject({ ok: false, error: 'forbidden' });
  expect(wrong.json.message).toContain('Ce n’est pas ton pseudo');

  const empty = await callV1('account/delete', { token, body: { confirmation: '' } });
  expect(empty.status).toBe(400);
  expect(empty.json.error).toBe('invalid_request');

  // Normalisation comme sur le site : espaces, majuscules et « @ » initial ignorés.
  // Code Apple fourni pour un compte sans identité Apple : ignoré, sans erreur.
  const ok = await callV1('account/delete', {
    token,
    body: { confirmation: `  @${user.username!.toUpperCase()} `, appleAuthorizationCode: 'code-sans-objet' },
  });
  expect(ok.status, JSON.stringify(ok.json)).toBe(200);
  expect(ok.json).toEqual({ ok: true, data: { deleted: true } });

  const service = serviceClient();
  const { data: authUser } = await service.auth.admin.getUserById(user.id);
  expect(authUser?.user ?? null).toBeNull();
  const { data: profile } = await service.from('profiles').select('id').eq('id', user.id).maybeSingle();
  expect(profile).toBeNull();
  const { data: files } = await service.storage.from('post-media').list(user.id);
  expect(files ?? []).toHaveLength(0);

  // Le jeton d'un compte supprimé n'ouvre plus rien.
  const after = await callV1('activity', { token, body: {} });
  expect(after.status).toBe(401);
  expect(after.json.error).toBe('not_authenticated');
});
