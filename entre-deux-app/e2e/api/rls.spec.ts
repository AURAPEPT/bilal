// RLS : un visiteur anonyme ne lit rien ; un non-ami ne lit pas les publications
// « amis » ; personne ne modifie la publication d'un autre.
import { expect, test } from '@playwright/test';
import { anonClient } from '../helpers/supabase';
import { createLoggedInUser, makeFriends, type TestUser } from '../helpers/users';

test.describe.configure({ mode: 'serial' });

let alice: TestUser; // autrice
let bob: TestUser; // inconnu d'Alice
let chloe: TestUser; // amie d'Alice
let friendsPostId: string;
let publicPostId: string;

test.beforeAll(async () => {
  [alice, bob, chloe] = await Promise.all([createLoggedInUser(), createLoggedInUser(), createLoggedInUser()]);
  await makeFriends(alice, chloe);
  const { data: fp, error: e1 } = await alice.client
    .from('posts')
    .insert({ body: 'Réservé à mes amis', category: 'moral', visibility: 'friends' })
    .select('id')
    .single();
  expect(e1).toBeNull();
  friendsPostId = fp!.id;
  const { data: pp, error: e2 } = await alice.client
    .from('posts')
    .insert({ body: 'Visible par tous les membres', category: 'tip', visibility: 'public' })
    .select('id')
    .single();
  expect(e2).toBeNull();
  publicPostId = pp!.id;
});

test('un visiteur anonyme ne lit aucune table', async () => {
  const anon = anonClient();
  for (const table of ['profiles', 'posts', 'comments', 'friendships', 'messages', 'conversations', 'notifications']) {
    const { data, error } = await anon.from(table).select('*').limit(1);
    expect(error, `lecture anonyme de ${table}`).not.toBeNull();
    expect(error!.code, `lecture anonyme de ${table}`).toBe('42501');
    expect(data).toBeNull();
  }
  const { error: rpcError } = await anon.rpc('feed_page', {});
  expect(rpcError).not.toBeNull();
});

test('un non-ami ne lit pas une publication « amis », un ami oui', async () => {
  const asBob = await bob.client.from('posts').select('id').in('id', [friendsPostId, publicPostId]);
  expect(asBob.error).toBeNull();
  expect(asBob.data!.map((p) => p.id)).toEqual([publicPostId]);

  const asChloe = await chloe.client.from('posts').select('id').in('id', [friendsPostId, publicPostId]);
  expect(asChloe.error).toBeNull();
  expect(asChloe.data!.map((p) => p.id).sort()).toEqual([friendsPostId, publicPostId].sort());

  const { data: canView } = await bob.client.rpc('can_view_post', { post_id: friendsPostId });
  expect(canView).toBe(false);

  const feed = await bob.client.rpc('feed_page', {});
  expect(feed.error).toBeNull();
  expect(JSON.stringify(feed.data)).not.toContain(friendsPostId);
});

test('impossible de modifier ou supprimer la publication d’un autre', async () => {
  for (const intruder of [bob, chloe]) {
    const upd = await intruder.client.from('posts').update({ body: 'piraté' }).eq('id', publicPostId).select('id');
    expect(upd.error !== null || upd.data!.length === 0).toBe(true);
    const del = await intruder.client.from('posts').delete().eq('id', publicPostId).select('id');
    expect(del.error !== null || del.data!.length === 0).toBe(true);
  }
  const { data } = await alice.client.from('posts').select('body').eq('id', publicPostId).single();
  expect(data!.body).toBe('Visible par tous les membres');
});

test('impossible de publier au nom d’un autre', async () => {
  const { error } = await bob.client
    .from('posts')
    .insert({ author_id: alice.id, body: 'usurpation', category: 'discut' });
  expect(error).not.toBeNull();
});
