// Storage : dossiers par utilisateur, types MIME et tailles des buckets, URL
// signées soumises à la visibilité du post (politiques de storage.objects).
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { registerVerifiedMedia } from '../helpers/media';
import { anonClient, tinyPng } from '../helpers/supabase';
import { createLoggedInUser, makeFriends, type TestUser } from '../helpers/users';

test.describe.configure({ mode: 'serial' });

let alice: TestUser;
let bob: TestUser; // inconnu d'Alice
let chloe: TestUser; // amie d'Alice
let privatePath: string; // média d'un post « amis » d'Alice

test.beforeAll(async () => {
  [alice, bob, chloe] = await Promise.all([createLoggedInUser(), createLoggedInUser(), createLoggedInUser()]);
  await makeFriends(alice, chloe);

  privatePath = `${alice.id}/${randomUUID()}.png`;
  const up = await alice.client.storage.from('post-media').upload(privatePath, tinyPng(), { contentType: 'image/png' });
  expect(up.error).toBeNull();
  // Fichier vérifié par le serveur avant d'être rattaché (registre, migration 8).
  await registerVerifiedMedia(alice.id, 'post-media', [privatePath]);
  const { data: post, error } = await alice.client
    .from('posts')
    .insert({ body: 'Photo pour mes amis', category: 'sortie', visibility: 'friends' })
    .select('id')
    .single();
  expect(error).toBeNull();
  const media = await alice.client.from('post_media').insert({ post_id: post!.id, path: privatePath, kind: 'image' });
  expect(media.error).toBeNull();
});

test('envoi dans son propre dossier accepté, hors de son dossier refusé', async () => {
  const own = await bob.client.storage.from('post-media').upload(`${bob.id}/${randomUUID()}.png`, tinyPng(), {
    contentType: 'image/png',
  });
  expect(own.error).toBeNull();

  for (const bucket of ['post-media', 'avatars', 'message-media']) {
    const { error } = await bob.client.storage
      .from(bucket)
      .upload(`${alice.id}/${randomUUID()}.png`, tinyPng(), { contentType: 'image/png' });
    expect(error, `envoi dans le dossier d'autrui (${bucket})`).not.toBeNull();
    expect(error!.message).toMatch(/row-level security/);
  }
  const anon = await anonClient()
    .storage.from('post-media')
    .upload(`${alice.id}/${randomUUID()}.png`, tinyPng(), { contentType: 'image/png' });
  expect(anon.error).not.toBeNull();
});

test('types MIME interdits refusés (HTML renommé en .png, SVG)', async () => {
  const html = Buffer.from('<html><script>alert(document.cookie)</script></html>');
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const cases: Array<[string, Buffer, string, string]> = [
    ['post-media', html, 'text/html', 'png'],
    ['post-media', svg, 'image/svg+xml', 'png'],
    ['avatars', svg, 'image/svg+xml', 'png'],
    ['message-media', html, 'text/html', 'png'],
  ];
  for (const [bucket, body, contentType, ext] of cases) {
    const { error } = await alice.client.storage
      .from(bucket)
      .upload(`${alice.id}/${randomUUID()}.${ext}`, body, { contentType });
    expect(error, `${contentType} dans ${bucket}`).not.toBeNull();
    expect(error!.message).toMatch(/mime type .* is not supported/);
  }
});

test('taille maximale du bucket appliquée (avatars : 2 Mio)', async () => {
  const big = Buffer.alloc(2 * 1024 * 1024 + 1024, 1);
  const { error } = await alice.client.storage
    .from('avatars')
    .upload(`${alice.id}/${randomUUID()}.png`, big, { contentType: 'image/png' });
  expect(error).not.toBeNull();
  expect(error!.message).toMatch(/maximum allowed size/);
});

test('URL signée d’un média invisible refusée ; autorisée pour une amie', async () => {
  const asBob = await bob.client.storage.from('post-media').createSignedUrl(privatePath, 60);
  expect(asBob.error).not.toBeNull();
  expect(asBob.data).toBeNull();
  const download = await bob.client.storage.from('post-media').download(privatePath);
  expect(download.error).not.toBeNull();
  const asAnon = await anonClient().storage.from('post-media').createSignedUrl(privatePath, 60);
  expect(asAnon.error).not.toBeNull();

  const asChloe = await chloe.client.storage.from('post-media').createSignedUrl(privatePath, 60);
  expect(asChloe.error).toBeNull();
  const res = await fetch(asChloe.data!.signedUrl);
  expect(res.status).toBe(200);
  expect(Buffer.from(await res.arrayBuffer()).equals(tinyPng())).toBe(true);

  // Jeton falsifié ou appliqué à un autre fichier : refusé.
  const tampered = asChloe.data!.signedUrl.replace(/token=[^&]+/, 'token=eyJhbGciOiJIUzI1NiJ9.e30.x');
  expect((await fetch(tampered)).status).toBe(400);
});
