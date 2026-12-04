-- =============================================================================
-- Scénario 20 : flux d'amitié (demande, doublons, acceptation, refus, retrait)
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');
select tests.create_user('ghost', false);

-- alice -> bob
select tests.login('alice');
insert into public.friendships (addressee_id) values (tests.uid('bob')) returning id as ab_request \gset
select tests.is(
  (select status::text from public.friendships where id = :'ab_request'), 'pending',
  'alice envoie une demande à bob (statut pending, requester par défaut = auth.uid())'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('bob')),
  'already_requested', 'doublon : alice ne peut pas renvoyer la même demande'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('alice')),
  'invalid_target', 'demande d''ami à soi-même refusée'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('ghost')),
  '%row-level security%', 'demande vers un compte non onboardé refusée'
);
select tests.throws(
  format('insert into public.friendships (addressee_id, status) values (%L, %L)', tests.uid('carol'), 'accepted'),
  '%permission denied%', 'impossible de créer une amitié directement « accepted »'
);
select tests.throws(
  format('update public.friendships set status = %L where id = %L', 'accepted', :'ab_request'),
  '%permission denied%', 'le demandeur ne peut pas modifier le statut de sa demande'
);
select tests.throws(
  format('select public.respond_friend_request(%L, true)', :'ab_request'),
  'not_found', 'le demandeur ne peut pas accepter sa propre demande'
);
select tests.logout();

-- bob ne peut pas créer le doublon inversé
select tests.login('bob');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'friend_request' and actor_id = %L and entity_id = %L$q$,
         tests.uid('alice'), :'ab_request'),
  1, 'bob reçoit une notification friend_request'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('alice')),
  'request_pending', 'doublon inversé : bob doit accepter la demande existante'
);
select tests.throws(
  format('update public.friendships set status = %L where id = %L', 'accepted', :'ab_request'),
  '%permission denied%', 'même le destinataire passe par respond_friend_request (pas d''UPDATE direct)'
);
select tests.logout();

-- carol (tierce personne) ne voit rien et ne peut rien faire
select tests.login('carol');
select tests.rows(
  format('select 1 from public.friendships where id = %L', :'ab_request'),
  0, 'une tierce personne ne voit pas la demande alice -> bob'
);
select tests.throws(
  format('select public.respond_friend_request(%L, true)', :'ab_request'),
  'not_found', 'une tierce personne ne peut pas accepter la demande'
);
select tests.affects(
  format('delete from public.friendships where id = %L', :'ab_request'),
  0, 'une tierce personne ne peut pas supprimer la demande'
);
select tests.throws(
  format('insert into public.friendships (requester_id, addressee_id) values (%L, %L)', tests.uid('alice'), tests.uid('dave')),
  '%row-level security%', 'impossible d''envoyer une demande au nom de quelqu''un d''autre'
);
select tests.is(
  public.are_friends(tests.uid('alice'), tests.uid('bob')), null::boolean,
  'are_friends(alice, bob) interrogé par carol : NULL (pas de fuite)'
);
select tests.logout();

-- bob accepte
select tests.login('bob');
select public.respond_friend_request(:'ab_request', true);
select tests.is(
  (select status::text from public.friendships where id = :'ab_request'), 'accepted',
  'bob accepte via respond_friend_request'
);
select tests.ok(
  (select responded_at is not null from public.friendships where id = :'ab_request'),
  'responded_at est renseigné à l''acceptation'
);
select tests.rows(
  format($q$select 1 from public.notifications where type = 'friend_request' and entity_id = %L$q$, :'ab_request'),
  0, 'la notification de demande disparaît une fois acceptée'
);
select tests.is(public.are_friends(tests.uid('bob'), tests.uid('alice')), true, 'are_friends(bob, alice) = vrai');
select tests.throws(
  format('select public.respond_friend_request(%L, true)', :'ab_request'),
  'not_found', 'une demande déjà acceptée ne peut pas être ré-acceptée'
);
select tests.logout();

select tests.login('alice');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'friend_accepted' and actor_id = %L$q$, tests.uid('bob')),
  1, 'alice est notifiée que bob a accepté'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('bob')),
  'already_friends', 'nouvelle demande entre amis refusée'
);
select tests.logout();

-- carol -> dave, dave refuse
select tests.login('carol');
insert into public.friendships (addressee_id) values (tests.uid('dave')) returning id as cd_request \gset
select tests.logout();
select tests.login('dave');
select public.respond_friend_request(:'cd_request', false);
select tests.rows(
  format('select 1 from public.friendships where id = %L', :'cd_request'),
  0, 'refus : la demande est supprimée'
);
select tests.rows(
  format('select 1 from public.notifications where entity_id = %L', :'cd_request'),
  0, 'refus : la notification de demande est supprimée'
);
select tests.logout();

-- carol -> alice puis annulation par carol
select tests.login('carol');
insert into public.friendships (addressee_id) values (tests.uid('alice')) returning id as ca_request \gset
select tests.affects(
  format('delete from public.friendships where id = %L', :'ca_request'),
  1, 'le demandeur peut annuler sa demande'
);
select tests.logout();
select tests.login('alice');
select tests.rows(
  format('select 1 from public.notifications where entity_id = %L', :'ca_request'),
  0, 'annulation : la notification reçue disparaît'
);
-- alice retire bob de ses amis
select tests.affects(
  format('delete from public.friendships where id = %L', :'ab_request'),
  1, 'l''un des deux amis peut supprimer l''amitié'
);
select tests.is(public.are_friends(tests.uid('alice'), tests.uid('bob')), false, 'après suppression : plus amis');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'friend_accepted' and entity_id = %L$q$, :'ab_request'),
  0, 'les notifications liées à l''amitié supprimée disparaissent'
);
select tests.logout();

rollback;
