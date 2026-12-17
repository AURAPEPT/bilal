// Jeu de données réaliste pour la vérification visuelle et l'accessibilité :
// deux ami·es, des posts (dont un avec photo), un commentaire, une offre, un groupe,
// une conversation avec photo. Tout passe par l'API sous RLS (comme l'application) ; les
// photos sont vérifiées par POST /api/v1/media/verify avant d'être rattachées (serveur Next
// requis : projets mobile / desktop).
import { randomBytes, randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { apiVerifyMedia } from './media';
import { createLoggedInUser, makeFriends, type TestUser } from './users';
import { realPng } from './ui';

export interface World {
  alice: TestUser;
  bob: TestUser;
  postId: string;
  photoPostId: string;
  offerId: string;
  groupSlug: string;
  conversationId: string;
}

async function uploadPng(user: TestUser, bucket: 'post-media' | 'message-media', seed: number): Promise<string> {
  const path = `${user.id}/${randomUUID()}.png`;
  const { error } = await user.client.storage
    .from(bucket)
    .upload(path, realPng(320, seed), { contentType: 'image/png' });
  expect(error).toBeNull();
  const verified = await apiVerifyMedia(user, bucket, [path], ['image']);
  expect(verified.status, JSON.stringify(verified.json)).toBe(200);
  return path;
}

export async function seedWorld(): Promise<World> {
  const alice = await createLoggedInUser({ displayName: 'Inès Martin', city: 'Lyon' });
  const bob = await createLoggedInUser({ displayName: 'Yanis Benali', city: 'Villeurbanne' });
  await makeFriends(alice, bob);

  const { data: post, error: e1 } = await bob.client
    .from('posts')
    .insert({
      author_id: bob.id,
      body: 'Astuce : après un entretien, j’envoie un petit mail de remerciement le soir même. Deux recruteurs m’ont rappelé grâce à ça 💪',
      category: 'tip',
      visibility: 'public',
    })
    .select('id')
    .single();
  expect(e1).toBeNull();
  await alice.client.from('comments').insert({ post_id: post!.id, author_id: alice.id, body: 'Merci, je teste demain !' });
  await alice.client.from('post_likes').insert({ post_id: post!.id, user_id: alice.id });

  const photoPostId = randomUUID();
  const { error: e2 } = await alice.client.from('posts').insert({
    id: photoPostId,
    author_id: alice.id,
    body: 'Le salon de l’alternance à Lyon, c’était blindé ! Prochain : 12 décembre.',
    category: 'sortie',
    visibility: 'friends',
  });
  expect(e2).toBeNull();
  const path = await uploadPng(alice, 'post-media', 5);
  const { error: e3 } = await alice.client
    .from('post_media')
    .insert({ post_id: photoPostId, owner_id: alice.id, path, kind: 'image', width: 320, height: 320, position: 0 });
  expect(e3).toBeNull();

  const { data: offer, error: e4 } = await bob.client
    .from('job_offers')
    .insert({
      contract: 'alternance',
      title: 'Alternance assistant·e RH (BTS SAM)',
      company: 'Atelier Lumière',
      city: 'Lyon 7e',
      salary: '1 100 € brut / mois',
      description: 'Accueil des candidat·es, suivi des dossiers, organisation des entretiens. Rythme 2 jours école / 3 jours entreprise.',
      contact: 'rh@atelier-lumiere.example',
    })
    .select('id')
    .single();
  expect(e4).toBeNull();

  const slug = `prepa-entretiens-${randomBytes(3).toString('hex')}`;
  const { error: e5 } = await alice.client.rpc('create_community', {
    slug,
    name: 'Prépa entretiens Lyon',
    description: 'On s’entraîne ensemble aux entretiens : questions pièges, simulations, retours.',
    visibility: 'public',
  });
  expect(e5).toBeNull();

  const { data: conversationId, error: e6 } = await alice.client.rpc('get_or_create_dm', { other_user: bob.id });
  expect(e6).toBeNull();
  await alice.client.from('messages').insert({ conversation_id: conversationId, sender_id: alice.id, body: 'Tu vas au job dating jeudi ?' });
  await bob.client.from('messages').insert({ conversation_id: conversationId, sender_id: bob.id, body: 'Oui ! On y va ensemble ? Je passe te prendre à 9 h.' });
  const msgPath = await uploadPng(bob, 'message-media', 11);
  const { error: e7 } = await bob.client
    .from('messages')
    .insert({ conversation_id: conversationId, sender_id: bob.id, body: 'Voilà le plan', media_path: msgPath, media_kind: 'image' });
  expect(e7).toBeNull();

  return { alice, bob, postId: post!.id, photoPostId, offerId: offer!.id, groupSlug: slug, conversationId: conversationId as string };
}
