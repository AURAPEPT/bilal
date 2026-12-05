-- =============================================================================
-- Scénario 40 : blocage — invisibilité mutuelle, plus aucune écriture possible
-- (alice bloque bob ; carol est amie des deux ; dave est un tiers)
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');

insert into public.friendships (requester_id, addressee_id, status, responded_at)
values
  (tests.uid('alice'), tests.uid('bob'), 'accepted', now()),
  (tests.uid('alice'), tests.uid('carol'), 'accepted', now()),
  (tests.uid('bob'), tests.uid('carol'), 'accepted', now());

-- -----------------------------------------------------------------------------
-- Avant le blocage : contenus croisés
-- -----------------------------------------------------------------------------
select tests.login('carol');
insert into public.posts (body, category) values ('Qui connaît une bonne agence d''intérim ?', 'discut')
  returning id as p_carol \gset
select public.create_community('entraide-lyon', 'Entraide Lyon') as community \gset
select public.create_group_chat('Team Lyon', array[tests.uid('alice'), tests.uid('bob')]) as grp \gset
select tests.logout();

select tests.login('alice');
insert into public.posts (body, category) values ('Mon astuce du jour', 'tip') returning id as p_alice \gset
insert into public.job_offers (contract, title, company, city, description) values ('cdd', 'CDD caissier·ère', 'Entreprise test', 'Lyon', 'Description de l''offre') returning id as o_alice \gset
insert into public.comments (post_id, body) values (:'p_carol', 'Essaie Randstad') returning id as c_alice \gset
select public.join_community(:'community');
select public.create_community('alice-prive', 'Le cercle d''alice', '', 'private') as alice_private \gset
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
insert into public.messages (conversation_id, body) values (:'dm', 'Salut bob');
insert into public.messages (conversation_id, body) values (:'grp', 'Coucou le groupe (alice)');
select tests.logout();

select tests.login('bob');
insert into public.posts (body, category) values ('Post public de bob', 'discut') returning id as p_bob_pub \gset
insert into public.posts (body, category, visibility) values ('Post amis de bob', 'moral', 'friends')
  returning id as p_bob_fr \gset
insert into public.job_offers (contract, title, company, city, description) values ('interim', 'Mission manutention', 'Entreprise test', 'Lyon', 'Description de l''offre') returning id as o_bob \gset
insert into public.comments (post_id, body) values (:'p_carol', 'Adecco aussi') returning id as c_bob \gset
insert into public.post_likes (post_id) values (:'p_alice');
select public.join_community(:'community');
insert into public.posts (body, category, community_id) values ('Post de bob dans la communauté', 'tip', :'community')
  returning id as p_bob_comm \gset
insert into public.messages (conversation_id, body) values (:'dm', 'Salut alice');
insert into public.messages (conversation_id, body) values (:'grp', 'Coucou le groupe (bob)');
insert into public.friendships (addressee_id) values (tests.uid('dave')) returning id as bob_to_dave \gset
select tests.logout();

-- -----------------------------------------------------------------------------
-- Garde-fous de block_user
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.throws('select public.block_user(auth.uid())', 'invalid_target', 'impossible de se bloquer soi-même');
select tests.throws('select public.block_user(gen_random_uuid())', 'not_found', 'bloquer un compte inexistant : not_found');
select tests.throws(
  format('insert into public.blocks (blocker_id, blocked_id) values (%L, %L)', tests.uid('carol'), tests.uid('dave')),
  '%row-level security%', 'impossible de créer un blocage au nom de quelqu''un d''autre'
);
select tests.rows(
  format($q$select 1 from public.notifications where type = 'post_like' and actor_id = %L$q$, tests.uid('bob')),
  1, 'avant blocage : alice voit la notification du like de bob'
);

-- alice bloque bob
select public.block_user(tests.uid('bob'));
select tests.lives(format('select public.block_user(%L)', tests.uid('bob')), 'block_user est idempotent');
select tests.rows(
  format('select 1 from public.blocks where blocked_id = %L', tests.uid('bob')),
  1, 'le bloqueur voit son blocage'
);
select tests.is(public.are_friends(tests.uid('alice'), tests.uid('bob')), false, 'bloquer met fin à l''amitié');
select tests.is(public.is_blocked_between(tests.uid('alice'), tests.uid('bob')), true, 'is_blocked_between(alice, bob) = vrai');

-- Ce que alice ne voit plus
select tests.rows(format('select 1 from public.profiles where id = %L', tests.uid('bob')), 0, 'alice ne voit plus le profil de bob');
select tests.rows(
  format('select 1 from public.posts where author_id = %L', tests.uid('bob')),
  0, 'alice ne voit plus aucun post de bob (public, amis, communauté)'
);
select tests.is(
  (select count(*) from public.feed_page() where author_id = tests.uid('bob')), 0::bigint,
  'feed_page : aucun post de bob pour alice'
);
select tests.rows(format('select 1 from public.job_offers where id = %L', :'o_bob'), 0, 'alice ne voit plus les offres de bob');
select tests.rows(
  format('select 1 from public.comments where post_id = %L', :'p_carol'),
  1, 'sur le post de carol, alice ne voit que son commentaire (pas celui de bob)'
);
select tests.rows(
  format('select 1 from public.post_likes where post_id = %L', :'p_alice'),
  0, 'alice ne voit plus le like de bob'
);
select tests.rows(
  format('select 1 from public.notifications where actor_id = %L', tests.uid('bob')),
  0, 'alice ne voit plus les notifications venant de bob'
);
select tests.rows(
  format('select 1 from public.community_members where community_id = %L and user_id = %L', :'community', tests.uid('bob')),
  0, 'alice ne voit plus bob dans la liste des membres de la communauté'
);
select tests.rows(
  format('select 1 from public.messages where conversation_id = %L and sender_id = %L', :'dm', tests.uid('bob')),
  0, 'alice ne voit plus les messages de bob (conversation 1:1)'
);
select tests.rows(
  format('select 1 from public.messages where conversation_id = %L and sender_id = %L', :'dm', tests.uid('alice')),
  1, 'alice garde ses propres messages'
);
select tests.rows(
  format('select 1 from public.messages where conversation_id = %L and sender_id = %L', :'grp', tests.uid('bob')),
  0, 'alice ne voit plus les messages de bob dans un groupe commun'
);
select tests.is(public.can_send_message(:'dm'), false, 'can_send_message(DM avec la personne bloquée) = faux');
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'encore là ?'),
  '%row-level security%', 'le bloqueur ne peut plus écrire dans la conversation 1:1'
);
select tests.lives(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'grp', 'Toujours dans le groupe'),
  'un groupe commun reste utilisable (avec les autres membres)'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Ce que bob (bloqué) ne voit plus et ne peut plus faire
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.rows(format('select 1 from public.profiles where id = %L', tests.uid('alice')), 0, 'bob ne voit plus le profil d''alice');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_alice'), 0, 'bob ne voit plus les posts d''alice');
select tests.rows(format('select 1 from public.job_offers where id = %L', :'o_alice'), 0, 'bob ne voit plus les offres d''alice');
select tests.rows(
  format('select 1 from public.comments where id = %L', :'c_alice'),
  0, 'bob ne voit plus les commentaires d''alice (même sous le post de carol)'
);
select tests.rows(
  format('select 1 from public.comments where id = %L', :'c_bob'),
  1, 'bob voit toujours son commentaire'
);
select tests.rows(
  format('select 1 from public.blocks where blocked_id = %L or blocker_id = %L', tests.uid('bob'), tests.uid('alice')),
  0, 'le bloqué ne voit pas la ligne de blocage'
);
select tests.affects(
  format('delete from public.blocks where blocker_id = %L', tests.uid('alice')),
  0, 'le bloqué ne peut pas lever le blocage'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('alice')),
  '%row-level security%', 'le bloqué ne peut pas envoyer de demande d''ami'
);
select tests.throws(
  format('select public.get_or_create_dm(%L)', tests.uid('alice')),
  'not_friends', 'le bloqué ne peut pas ouvrir de conversation 1:1'
);
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'tu m''as bloqué ?'),
  '%row-level security%', 'le bloqué ne peut plus écrire dans la conversation 1:1 existante'
);
select tests.rows(
  format('select 1 from public.messages where conversation_id = %L and sender_id = %L', :'grp', tests.uid('alice')),
  0, 'bob ne voit plus les messages d''alice dans le groupe'
);
select tests.throws(
  format('insert into public.post_likes (post_id) values (%L)', :'p_alice'),
  '%row-level security%', 'le bloqué ne peut pas liker les posts du bloqueur'
);
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_alice', 'Hé !'),
  '%row-level security%', 'le bloqué ne peut pas commenter les posts du bloqueur'
);
select tests.throws(
  format('insert into public.offer_interests (offer_id) values (%L)', :'o_alice'),
  '%row-level security%', 'le bloqué ne peut pas se déclarer intéressé par une offre du bloqueur'
);
select tests.throws(
  format('select public.create_group_chat(%L, array[%L, %L]::uuid[])', 'Nouveau groupe', tests.uid('alice'), tests.uid('carol')),
  'not_friends', 'le bloqué ne peut pas ajouter le bloqueur à un nouveau groupe'
);
select tests.is(
  public.join_community(:'alice_private')::text, 'pending',
  'le bloqué peut demander à rejoindre la communauté privée du bloqueur (demande muette)'
);
select tests.logout();

select tests.login('alice');
select tests.rows(
  format('select 1 from public.notifications where entity_id = %L', :'alice_private'),
  0, 'aucune notification de demande d''adhésion venant de la personne bloquée'
);
select tests.rows(
  format('select 1 from public.community_members where community_id = %L and user_id = %L', :'alice_private', tests.uid('bob')),
  0, 'la demande d''adhésion de la personne bloquée est invisible pour le bloqueur'
);
select tests.logout();

-- Les tiers ne savent rien des blocages des autres.
select tests.login('carol');
select tests.is(
  public.is_blocked_between(tests.uid('alice'), tests.uid('bob')), null::boolean,
  'is_blocked_between(alice, bob) interrogé par carol : NULL'
);
select tests.rows(
  format('select 1 from public.comments where post_id = %L', :'p_carol'),
  2, 'carol voit les commentaires d''alice et de bob sur son post'
);
select tests.rows(
  format('select 1 from public.messages where conversation_id = %L', :'grp'),
  3, 'carol voit tous les messages du groupe'
);
select tests.logout();

-- dave bloque bob : la demande d'ami en attente de bob disparaît.
select tests.login('dave');
select public.block_user(tests.uid('bob'));
select tests.rows(
  format('select 1 from public.friendships where id = %L', :'bob_to_dave'),
  0, 'bloquer supprime la demande d''ami en attente'
);
select tests.rows(
  format('select 1 from public.notifications where entity_id = %L', :'bob_to_dave'),
  0, 'bloquer supprime la notification de demande d''ami'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- my_blocked_members() : MES blocages seulement, avec de quoi les afficher
-- -----------------------------------------------------------------------------
select tests.is(
  pg_get_function_result('public.my_blocked_members()'::regprocedure),
  'TABLE(blocked_id uuid, username text, display_name text, avatar_path text, created_at timestamp with time zone)',
  'my_blocked_members : uniquement identifiant, pseudo, nom, avatar et date du blocage'
);
select tests.login('alice');
select tests.is(
  (select string_agg(username || '/' || display_name, ',') from public.my_blocked_members()), 'bob/Bob',
  'my_blocked_members : alice voit le membre qu''elle a bloqué (profil masqué par ailleurs)'
);
select tests.rows(format('select 1 from public.profiles where id = %L', tests.uid('bob')), 0, '(le profil de bob reste masqué à alice)');
select tests.logout();
select tests.login('bob');
select tests.rows('select 1 from public.my_blocked_members()', 0, 'my_blocked_members : bob ne voit pas qui l''a bloqué');
select tests.logout();
select tests.login('dave');
select tests.is(
  (select array_agg(blocked_id) from public.my_blocked_members()), array[tests.uid('bob')],
  'my_blocked_members : dave ne voit que son propre blocage (pas celui d''alice)'
);
select tests.logout();
select tests.login_anon();
select tests.throws('select * from public.my_blocked_members()', '%permission denied%', 'my_blocked_members : interdit aux visiteurs');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Déblocage : visibilité rétablie, amitié NON rétablie
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.lives(format('select public.unblock_user(%L)', tests.uid('alice')), 'unblock_user sans blocage : sans effet');
select tests.logout();
select tests.login('alice');
select public.unblock_user(tests.uid('bob'));
select tests.rows(format('select 1 from public.profiles where id = %L', tests.uid('bob')), 1, 'après déblocage : profil de nouveau visible');
select tests.rows(
  format('select 1 from public.posts where id = %L', :'p_bob_pub'),
  1, 'après déblocage : posts publics de nouveau visibles'
);
select tests.rows(
  format('select 1 from public.posts where id = %L', :'p_bob_fr'),
  0, 'après déblocage : l''amitié n''est pas rétablie (posts « friends » invisibles)'
);
select tests.throws(
  format('select public.get_or_create_dm(%L)', tests.uid('bob')),
  'not_friends', 'après déblocage : pas de conversation 1:1 sans redevenir amis'
);
select tests.logout();

rollback;
