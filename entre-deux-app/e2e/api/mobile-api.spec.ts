// Migration 8 (API mobile), vue depuis l'API comme l'appli iPhone (supabase-js sous RLS) :
//   - registre des médias vérifiés : refus d'un fichier non vérifié, fichier vérifié non
//     remplaçable (upsert, suppression puis renvoi, URL signée d'envoi) ;
//   - filtre de contenu : refus, leetspeak, faux positif évité, liste illisible, serveur non filtré.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { humanizeError } from '../../src/lib/errors';
import { registerVerifiedMedia } from '../helpers/media';
import { serviceClient, tinyPng } from '../helpers/supabase';
import { createLoggedInUser, makeFriends, type TestUser } from '../helpers/users';

test.describe.configure({ mode: 'serial' });

const html = Buffer.from('<html><script>alert(1)</script></html>');

let alice: TestUser;
let bob: TestUser;
let postId: string;

async function upload(user: TestUser, bucket: 'post-media' | 'message-media', ext = 'png'): Promise<string> {
  const path = `${user.id}/${randomUUID()}.${ext}`;
  const { error } = await user.client.storage.from(bucket).upload(path, tinyPng(), { contentType: 'image/png' });
  expect(error).toBeNull();
  return path;
}

async function download(bucket: string, path: string): Promise<Buffer | null> {
  const { data } = await serviceClient().storage.from(bucket).download(path);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

test.beforeAll(async () => {
  [alice, bob] = await Promise.all([createLoggedInUser(), createLoggedInUser()]);
  await makeFriends(alice, bob);
  const { data, error } = await alice.client
    .from('posts')
    .insert({ body: 'Mes photos du salon', category: 'sortie' })
    .select('id')
    .single();
  expect(error).toBeNull();
  postId = data!.id;
});

test.describe('registre des médias vérifiés', () => {
  test('fichier envoyé mais non vérifié : rattachement refusé (post, message, avatar)', async () => {
    const path = await upload(alice, 'post-media');
    const media = await alice.client.from('post_media').insert({ post_id: postId, path, kind: 'image' });
    expect(media.error?.message).toBe('invalid_media');
    expect(humanizeError(media.error)).toContain('Ce fichier n’a pas pu être ajouté');

    const { data: dm } = await alice.client.rpc('get_or_create_dm', { other_user: bob.id });
    const msgPath = await upload(alice, 'message-media');
    const message = await alice.client
      .from('messages')
      .insert({ conversation_id: dm, media_path: msgPath, media_kind: 'image' });
    expect(message.error?.message).toBe('invalid_media');

    const avatarPath = `${alice.id}/${randomUUID()}.png`;
    expect((await alice.client.storage.from('avatars').upload(avatarPath, tinyPng(), { contentType: 'image/png' })).error).toBeNull();
    const avatar = await alice.client.from('profiles').update({ avatar_path: avatarPath }).eq('id', alice.id);
    expect(avatar.error?.message).toBe('invalid_media');
  });

  test('fichier vérifié : accepté, mais pas pour un autre bucket', async () => {
    const path = await upload(alice, 'post-media');
    await registerVerifiedMedia(alice.id, 'post-media', [path]);
    const media = await alice.client.from('post_media').insert({ post_id: postId, path, kind: 'image', position: 1 });
    expect(media.error).toBeNull();

    // Même nom envoyé dans message-media : seul le fichier de post-media est vérifié.
    expect((await alice.client.storage.from('message-media').upload(path, tinyPng(), { contentType: 'image/png' })).error).toBeNull();
    const { data: dm } = await alice.client.rpc('get_or_create_dm', { other_user: bob.id });
    const message = await alice.client.from('messages').insert({ conversation_id: dm, media_path: path, media_kind: 'image' });
    expect(message.error?.message).toBe('invalid_media');
  });

  test('fichier vérifié non remplaçable : upsert, suppression puis renvoi', async () => {
    const path = await upload(alice, 'post-media');
    await registerVerifiedMedia(alice.id, 'post-media', [path]);

    const upsert = await alice.client.storage.from('post-media').upload(path, html, { contentType: 'image/png', upsert: true });
    expect(upsert.error).not.toBeNull();
    expect(await download('post-media', path)).toEqual(tinyPng());

    const removed = await alice.client.storage.from('post-media').remove([path]);
    expect(removed.error).toBeNull();
    expect(removed.data).toHaveLength(1);
    const again = await alice.client.storage.from('post-media').upload(path, html, { contentType: 'image/png' });
    expect(again.error).not.toBeNull();
    expect(await download('post-media', path)).toBeNull();
  });

  test('URL signée d’envoi obtenue AVANT la vérification : plus d’écrasement après', async () => {
    const path = `${alice.id}/${randomUUID()}.png`;
    const signed = await alice.client.storage.from('post-media').createSignedUploadUrl(path, { upsert: true });
    expect(signed.error).toBeNull();
    const first = await alice.client.storage
      .from('post-media')
      .uploadToSignedUrl(path, signed.data!.token, tinyPng(), { contentType: 'image/png' });
    expect(first.error).toBeNull();
    await registerVerifiedMedia(alice.id, 'post-media', [path]);
    expect((await alice.client.from('post_media').insert({ post_id: postId, path, kind: 'image', position: 2 })).error).toBeNull();

    // L'URL signée contourne les politiques Storage : c'est le trigger de la base qui refuse.
    const overwrite = await alice.client.storage
      .from('post-media')
      .uploadToSignedUrl(path, signed.data!.token, html, { contentType: 'image/png', upsert: true });
    expect(overwrite.error).not.toBeNull();
    expect(await download('post-media', path)).toEqual(tinyPng());

    expect((await alice.client.storage.from('post-media').remove([path])).error).toBeNull();
    const recreate = await alice.client.storage
      .from('post-media')
      .uploadToSignedUrl(path, signed.data!.token, html, { contentType: 'image/png' });
    expect(recreate.error).not.toBeNull();
    expect(await download('post-media', path)).toBeNull();

    // Nouvelle URL signée pour ce nom : refusée dès la création.
    const fresh = await alice.client.storage.from('post-media').createSignedUploadUrl(path, { upsert: true });
    expect(fresh.error).not.toBeNull();
  });

  test('RPC du registre réservées au serveur', async () => {
    const begin = await alice.client.rpc('begin_media_verification', {
      p_owner: alice.id,
      p_bucket: 'post-media',
      p_names: [`${alice.id}/${randomUUID()}.png`],
    });
    expect(begin.error).not.toBeNull();
    const register = await alice.client.rpc('register_verified_media', { p_owner: alice.id, p_bucket: 'post-media', p_items: [] });
    expect(register.error).not.toBeNull();
    const purge = await alice.client.rpc('purge_verified_media');
    expect(purge.error).not.toBeNull();
  });
});

test.describe('filtre de contenu', () => {
  test('terme refusé, y compris déguisé ; message neutre', async () => {
    for (const body of ['Franchement, sale nègre', 'S4L3 N3GR3', 's.a.l.e n.e.g.r.e', 'Heil Hitler !']) {
      const { error } = await alice.client.from('posts').insert({ body, category: 'discut' });
      expect(error?.message, body).toBe('content_filtered');
      expect(humanizeError(error)).toBe('Ton texte contient un terme refusé par nos règles. Reformule-le.');
    }
    const comment = await bob.client.from('comments').insert({ post_id: postId, body: 'mort aux juifs' });
    expect(comment.error?.message).toBe('content_filtered');
    const bio = await bob.client.from('profiles').update({ bio: 'je vais te violer' }).eq('id', bob.id);
    expect(bio.error?.message).toBe('content_filtered');
  });

  test('pas de faux positif sur les mots proches', async () => {
    const { error } = await bob.client
      .from('posts')
      .insert({ body: 'Réunion dans la salle arabe du musée, je parle arabe. Youpi !', category: 'discut' });
    expect(error).toBeNull();
  });

  test('liste illisible pour les membres ; le serveur n’est pas filtré', async () => {
    const read = await alice.client.from('moderation_terms').select('term');
    expect(read.error).not.toBeNull();
    const write = await alice.client.from('moderation_terms').insert({ term: 'bonjour' });
    expect(write.error).not.toBeNull();

    const service = serviceClient();
    const { data, error } = await service.from('moderation_terms').select('term').limit(1);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    const post = await service
      .from('posts')
      .insert({ author_id: alice.id, body: 'sale nègre (citation conservée par l’équipe)', category: 'discut' })
      .select('id')
      .single();
    expect(post.error).toBeNull();
    await service.from('posts').delete().eq('id', post.data!.id);
  });
});
