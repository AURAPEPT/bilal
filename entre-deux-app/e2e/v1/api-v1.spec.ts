// Routes /api/v1 de l'appli iPhone (contrat : docs/API_V1.md), appelées en HTTP sur
// `next start` avec un jeton Bearer de la pile locale : règles communes, vérification des
// médias, activité. Suppression de compte : account-delete.spec.ts.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiVerifyMedia, callV1, type V1Response } from '../helpers/media';
import { serviceClient, tinyPng } from '../helpers/supabase';
import { createLoggedInUser, type TestUser } from '../helpers/users';

let alice: TestUser;
let bob: TestUser;

test.beforeAll(async () => {
  [alice, bob] = await Promise.all([createLoggedInUser(), createLoggedInUser()]);
});

function expectApiHeaders(res: V1Response) {
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(res.headers.get('cache-control')).toBe('private, no-store');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  // Hors proxy : jamais de cookie de session ni de redirection vers /connexion.
  expect(res.headers.get('set-cookie')).toBeNull();
  expect([301, 302, 303, 307, 308]).not.toContain(res.status);
}

function expectError(res: V1Response, status: number, code: string) {
  expect(res.status, JSON.stringify(res.json)).toBe(status);
  expect(res.json.ok).toBe(false);
  expect(res.json.error).toBe(code);
  expect(typeof res.json.message).toBe('string');
  expect(res.json.message.length).toBeGreaterThan(0);
  // Jamais de détail technique dans le message destiné à la personne.
  expect(res.json.message).not.toMatch(/sql|constraint|postgres|stack|exception|undefined/i);
  expectApiHeaders(res);
}

async function upload(user: TestUser, bucket: 'post-media' | 'message-media' | 'avatars', body: Buffer, ext = 'png') {
  const path = `${user.id}/${randomUUID()}.${ext}`;
  const { error } = await user.client.storage.from(bucket).upload(path, body, { contentType: 'image/png' });
  expect(error).toBeNull();
  return path;
}

async function exists(bucket: string, path: string): Promise<boolean> {
  const [folder, name] = path.split('/');
  const { data } = await serviceClient().storage.from(bucket).list(folder, { search: name });
  return (data ?? []).some((f) => f.name === name);
}

test.describe('règles communes', () => {
  for (const route of ['media/verify', 'account/delete', 'activity']) {
    test(`${route} : sans jeton ou jeton invalide → 401, autres méthodes → 405`, async () => {
      expectError(await callV1(route, { body: {} }), 401, 'not_authenticated');
      expectError(await callV1(route, { token: 'abc.def.ghi', body: {} }), 401, 'not_authenticated');
      expectError(await callV1(route, { body: {}, headers: { Authorization: 'Basic dXNlcjpwYXNz' } }), 401, 'not_authenticated');
      for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS']) {
        const res = await callV1(route, { method, token: alice.session.access_token });
        expectError(res, 405, 'method_not_allowed');
        expect(res.headers.get('allow')).toBe('POST');
      }
    });
  }

  test('corps : JSON illisible → 400, champ en trop → 400, mauvais type → 415, trop gros → 413', async () => {
    const token = alice.session.access_token;
    expectError(
      await callV1('media/verify', { token, rawBody: '{"bucket":', headers: { 'Content-Type': 'application/json' } }),
      400,
      'invalid_request',
    );
    expectError(
      await callV1('media/verify', { token, body: { bucket: 'post-media', paths: [`${alice.id}/${randomUUID()}.png`], expected: ['image'], extra: 1 } }),
      400,
      'invalid_request',
    );
    expectError(
      await callV1('media/verify', { token, rawBody: 'bucket=post-media', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }),
      415,
      'unsupported_media_type',
    );
    const big = JSON.stringify({ bucket: 'post-media', paths: ['x'.repeat(17 * 1024)], expected: ['image'] });
    expectError(
      await callV1('media/verify', { token, rawBody: big, headers: { 'Content-Type': 'application/json' } }),
      413,
      'payload_too_large',
    );
  });
});

test.describe('POST /api/v1/media/verify', () => {
  test('vraie image : vérifiée, inscrite, puis rattachable à un post', async () => {
    const path = await upload(alice, 'post-media', tinyPng());
    const res = await apiVerifyMedia(alice, 'post-media', [path], ['image']);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    expect(res.json).toEqual({ ok: true, data: { media: [{ path, kind: 'image', mime: 'image/png' }] } });
    expectApiHeaders(res);

    const { data: post } = await alice.client.from('posts').insert({ body: 'Photo vérifiée', category: 'sortie' }).select('id').single();
    const media = await alice.client.from('post_media').insert({ post_id: post!.id, path, kind: 'image' });
    expect(media.error).toBeNull();
    // Vérifier deux fois le même fichier est sans effet de bord.
    expect((await apiVerifyMedia(alice, 'post-media', [path], ['image'])).status).toBe(200);
  });

  test('HTML déguisé en image : 422, fichier supprimé', async () => {
    const path = await upload(alice, 'post-media', Buffer.from('<html><script>alert(1)</script></html>'));
    expectError(await apiVerifyMedia(alice, 'post-media', [path], ['image']), 422, 'invalid_media');
    expect(await exists('post-media', path)).toBe(false);
  });

  test('type annoncé différent du type réel : 422 ; plusieurs fichiers : tout ou rien', async () => {
    const png = await upload(alice, 'post-media', tinyPng(), 'mp4');
    expectError(await apiVerifyMedia(alice, 'post-media', [png], ['video']), 422, 'invalid_media');
    expect(await exists('post-media', png)).toBe(false);

    const good = await upload(alice, 'post-media', tinyPng());
    const bad = await upload(alice, 'post-media', Buffer.from('pas une image'));
    expectError(await apiVerifyMedia(alice, 'post-media', [good, bad], ['image', 'image']), 422, 'invalid_media');
    expect(await exists('post-media', good)).toBe(false);
  });

  test('fichier d’un autre membre : 403, et son fichier n’est pas touché', async () => {
    const path = await upload(bob, 'post-media', tinyPng());
    expectError(await apiVerifyMedia(alice, 'post-media', [path], ['image']), 403, 'forbidden');
    expect(await exists('post-media', path)).toBe(true);
  });

  test('requêtes hors contrat : 400', async () => {
    const a = `${alice.id}/${randomUUID()}.png`;
    const b = `${alice.id}/${randomUUID()}.png`;
    expectError(await apiVerifyMedia(alice, 'avatars', [a, b], ['image', 'image']), 400, 'invalid_request');
    expectError(await apiVerifyMedia(alice, 'message-media', [a], ['video']), 400, 'invalid_request');
    expectError(await apiVerifyMedia(alice, 'post-media', [a, b], ['video', 'image']), 400, 'invalid_request');
    expectError(await apiVerifyMedia(alice, 'post-media', [a, a], ['image', 'image']), 400, 'invalid_request');
    expectError(await apiVerifyMedia(alice, 'post-media', [a], ['image', 'image']), 400, 'invalid_request');
    expectError(await apiVerifyMedia(alice, 'post-media', [`${alice.id}/../x.png`], ['image']), 400, 'invalid_request');
  });

  test('fichier absent : 422', async () => {
    expectError(await apiVerifyMedia(alice, 'post-media', [`${alice.id}/${randomUUID()}.png`], ['image']), 422, 'invalid_media');
  });

  test('compte suspendu : 403', async () => {
    const carol = await createLoggedInUser();
    const path = await upload(carol, 'avatars', tinyPng());
    const until = new Date(Date.now() + 3 * 86_400_000).toISOString();
    expect((await serviceClient().from('profiles').update({ suspended_until: until }).eq('id', carol.id)).error).toBeNull();
    const res = await apiVerifyMedia(carol, 'avatars', [path], ['image']);
    expectError(res, 403, 'forbidden');
    expect(res.json.message).toContain('suspendu');
  });

  test('limite : 120 fichiers vérifiés par heure → 429', async () => {
    const dave = await createLoggedInUser();
    const service = serviceClient();
    for (let i = 0; i < 30; i++) {
      const names = Array.from({ length: 4 }, () => `${dave.id}/${randomUUID()}.png`);
      const { error } = await service.rpc('begin_media_verification', { p_owner: dave.id, p_bucket: 'post-media', p_names: names });
      expect(error).toBeNull();
    }
    const path = await upload(dave, 'post-media', tinyPng());
    const limited = await apiVerifyMedia(dave, 'post-media', [path], ['image']);
    expectError(limited, 429, 'rate_limited');
    expect(limited.json.message).toContain('plus tard');
    // Limite atteinte : le fichier n'est pas supprimé (il pourra être vérifié plus tard).
    expect(await exists('post-media', path)).toBe(true);
  });
});

test.describe('POST /api/v1/activity', () => {
  test('enregistre l’activité du jour (corps {} ou vide), idempotent', async () => {
    const token = bob.session.access_token;
    const first = await callV1('activity', { token, body: {} });
    expect(first.status, JSON.stringify(first.json)).toBe(200);
    expect(first.json).toEqual({ ok: true, data: { recorded: true } });
    expectApiHeaders(first);
    expect((await callV1('activity', { token, body: {} })).json).toEqual({ ok: true, data: { recorded: true } });
    expect((await callV1('activity', { token })).status).toBe(200);
    expectError(await callV1('activity', { token, body: { foo: 1 } }), 400, 'invalid_request');
    expectError(
      await callV1('activity', { token, rawBody: 'x', headers: { 'Content-Type': 'text/plain' } }),
      415,
      'unsupported_media_type',
    );
  });
});
