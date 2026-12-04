// RPC et limites de débit.
import { expect, test } from '@playwright/test';
import { createLoggedInUser, makeFriends } from '../helpers/users';

test('get_or_create_dm refusé entre non-amis, accepté (et idempotent) entre amis', async () => {
  const [alice, bob, chloe] = await Promise.all([createLoggedInUser(), createLoggedInUser(), createLoggedInUser()]);
  await makeFriends(alice, chloe);

  const refused = await alice.client.rpc('get_or_create_dm', { other_user: bob.id });
  expect(refused.error).not.toBeNull();
  expect(refused.error!.message).toBe('not_friends');
  expect(refused.data).toBeNull();

  const dm = await alice.client.rpc('get_or_create_dm', { other_user: chloe.id });
  expect(dm.error).toBeNull();
  expect(dm.data).toMatch(/^[0-9a-f-]{36}$/);
  const again = await chloe.client.rpc('get_or_create_dm', { other_user: alice.id });
  expect(again.data).toBe(dm.data);

  // Bob ne voit pas la conversation d'Alice et Chloé.
  const spy = await bob.client.from('conversations').select('id').eq('id', dm.data as string);
  expect(spy.data ?? []).toHaveLength(0);
});

test('limite de débit : 5 publications par minute, la 6e est refusée', async () => {
  const user = await createLoggedInUser();
  for (let i = 1; i <= 5; i++) {
    const { error } = await user.client.from('posts').insert({ body: `Publication ${i}`, category: 'discut' });
    expect(error, `publication ${i}`).toBeNull();
  }
  const { error } = await user.client.from('posts').insert({ body: 'Publication 6', category: 'discut' });
  expect(error).not.toBeNull();
  expect(error!.message).toBe('rate_limited');
});
