-- =============================================================================
-- Scénario 95 : RGPD — export des données, suppression définitive du compte
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');

insert into public.friendships (requester_id, addressee_id, status, responded_at)
values
  (tests.uid('alice'), tests.uid('bob'), 'accepted', now()),
  (tests.uid('alice'), tests.uid('carol'), 'accepted', now());

-- -----------------------------------------------------------------------------
-- alice a de l'activité partout
-- -----------------------------------------------------------------------------
select tests.login('bob');
insert into public.posts (body, category) values ('Post de bob', 'discut') returning id as p_bob \gset
insert into public.job_offers (contract, title, company, city, description) values ('cdi', 'Offre de bob', 'Entreprise test', 'Lyon', 'Description de l''offre') returning id as o_bob \gset
select tests.logout();

select tests.login('alice');
insert into public.posts (body, category) values ('Post d''alice', 'tip') returning id as p_alice \gset
insert into public.comments (post_id, body) values (:'p_bob', 'Commentaire d''alice');
insert into public.post_likes (post_id) values (:'p_bob');
insert into public.offer_interests (offer_id) values (:'o_bob');
insert into public.job_offers (contract, title, company, city, description) values ('interim', 'Offre d''alice', 'Entreprise test', 'Lyon', 'Description de l''offre');
select public.create_community('commu-alice', 'Commu d''alice') as commu \gset
select public.create_community('solo-alice', 'Toute seule') as solo \gset
select public.create_group_chat('Groupe d''alice', array[tests.uid('bob'), tests.uid('carol')]) as grp \gset
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
insert into public.messages (conversation_id, body) values (:'grp', 'Message d''alice (groupe)');
insert into public.messages (conversation_id, body) values (:'dm', 'Message d''alice (DM)');
insert into public.reports (target_type, target_id, reason) values ('offer', :'o_bob', 'spam');
select tests.logout();

select tests.login('bob');
select public.join_community(:'commu');
insert into public.post_likes (post_id) values (:'p_alice');
insert into public.messages (conversation_id, body) values (:'dm', 'Message de bob (DM)');
insert into public.messages (conversation_id, body) values (:'grp', 'Message de bob (groupe)');
select tests.logout();

select tests.login('carol');
select public.join_community(:'commu');
select tests.logout();

-- alice nomme carol admin de sa communauté (héritière prioritaire).
select tests.login('alice');
update public.community_members set role = 'admin' where community_id = :'commu' and user_id = tests.uid('carol');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Export
-- -----------------------------------------------------------------------------
select tests.login('alice');
select public.export_my_data() as export \gset
select tests.is(:'export'::jsonb ->> 'format', 'entre-deux-export-v1', 'export : format identifié');
select tests.is(:'export'::jsonb -> 'account' ->> 'email', 'alice@example.test', 'export : e-mail du compte inclus');
select tests.is(:'export'::jsonb -> 'profile' ->> 'username', 'alice', 'export : profil inclus');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'posts'), 1, 'export : posts');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'comments'), 1, 'export : commentaires');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'post_likes'), 1, 'export : likes donnés');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'friendships'), 2, 'export : relations d''amitié');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'job_offers'), 1, 'export : offres publiées');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'offer_interests'), 1, 'export : intérêts déclarés');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'community_memberships'), 2, 'export : adhésions');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'conversation_memberships'), 2, 'export : conversations');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'messages_sent'), 2, 'export : uniquement les messages envoyés par alice');
select tests.is(jsonb_array_length(:'export'::jsonb -> 'reports'), 1, 'export : signalements envoyés');
select tests.ok(
  not exists (
    select 1 from jsonb_array_elements(:'export'::jsonb -> 'messages_sent') m
    where m ->> 'sender_id' <> tests.uid('alice')::text
  ),
  'export : aucun message d''autrui'
);
select tests.ok(:'export'::jsonb -> 'notifications' is not null, 'export : notifications incluses');
select tests.ok(
  exists (
    select 1 from jsonb_array_elements(:'export'::jsonb -> 'conversation_memberships') e
    where e ->> 'conversation_title' = 'Groupe d''alice' and (e ->> 'conversation_created_by_me')::boolean
  ),
  'export : conversations avec leur titre et leur créateur'
);
select tests.is(jsonb_array_length(:'export'::jsonb -> 'communities_owned'), 2, 'export : groupes créés');
select tests.ok(:'export'::jsonb -> 'activity' ? 'last_active_on', 'export : suivi d''activité inclus');
select tests.ok(
  (:'export'::jsonb -> 'reports' -> 0) ? 'authorities_notified_at' and not ((:'export'::jsonb -> 'reports' -> 0) ? 'reporter_id'),
  'export : suivi légal des signalements envoyés'
);
select tests.logout();

select tests.login('bob');
select public.export_my_data() as bob_export \gset
select tests.is(jsonb_array_length(:'bob_export'::jsonb -> 'reports'), 0, 'export de bob : les signalements le visant n''apparaissent pas');
select tests.is(jsonb_array_length(:'bob_export'::jsonb -> 'messages_sent'), 2, 'export de bob : ses propres messages seulement');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Suppression du compte d'alice (auth.admin.deleteUser => delete from auth.users)
-- -----------------------------------------------------------------------------
select tests.ok(
  exists (select 1 from private.rate_limit_events where user_id = tests.uid('alice')),
  'avant suppression : alice a des entrées dans le journal des limites'
);
-- Comme GoTrue (rôle supabase_auth_admin) lors de auth.admin.deleteUser().
select tests.uid('alice') as alice_id \gset
set local role supabase_auth_admin;
delete from auth.users where id = :'alice_id';
reset role;

select tests.ok(not exists (select 1 from public.profiles where id = tests.uid('alice')), 'profil supprimé');
select tests.ok(
  exists (
    select 1 from private.legal_retention
    where user_id = :'alice_id' and username = 'alice' and email = 'alice@example.test'
  ),
  'archive LCEN : identifiant, pseudo et e-mail conservés (décret 2021-1362)'
);
select tests.ok(not exists (select 1 from public.posts where author_id = tests.uid('alice')), 'posts supprimés');
select tests.ok(not exists (select 1 from public.comments where author_id = tests.uid('alice')), 'commentaires supprimés');
select tests.ok(not exists (select 1 from public.post_likes where user_id = tests.uid('alice')), 'likes supprimés');
select tests.ok(not exists (select 1 from public.job_offers where author_id = tests.uid('alice')), 'offres supprimées');
select tests.ok(not exists (select 1 from public.offer_interests where user_id = tests.uid('alice')), 'intérêts supprimés');
select tests.ok(
  not exists (select 1 from public.friendships where tests.uid('alice') in (requester_id, addressee_id)),
  'amitiés supprimées'
);
select tests.ok(not exists (select 1 from public.messages where sender_id = tests.uid('alice')), 'messages supprimés');
select tests.ok(
  not exists (select 1 from public.notifications where tests.uid('alice') in (user_id, actor_id)),
  'notifications (reçues et émises) supprimées'
);
select tests.ok(not exists (select 1 from private.rate_limit_events where user_id = tests.uid('alice')), 'journal des limites purgé');
select tests.ok(
  exists (select 1 from public.reports where reporter_id is null and target_id = :'o_bob'),
  'les signalements restent pour la modération, anonymisés'
);
select tests.is((select comment_count from public.posts where id = :'p_bob'), 0, 'compteur de commentaires du post de bob mis à jour');
select tests.is((select like_count from public.posts where id = :'p_bob'), 0, 'compteur de likes du post de bob mis à jour');
select tests.is((select interest_count from public.job_offers where id = :'o_bob'), 0, 'compteur d''intérêts de l''offre de bob mis à jour');
select tests.ok(not exists (select 1 from public.communities where id = :'solo'), 'communauté dont alice était la seule membre supprimée');
select tests.is(
  (select owner_id from public.communities where id = :'commu'), tests.uid('carol'),
  'communauté : propriété transmise à l''admin (carol)'
);
select tests.is(
  (select role::text from public.community_members where community_id = :'commu' and user_id = tests.uid('carol')), 'owner',
  'communauté : carol a le rôle owner'
);
select tests.is((select member_count from public.communities where id = :'commu'), 2, 'communauté : member_count à jour');
select tests.is(
  (select count(*) from public.conversation_members where conversation_id = :'grp' and role = 'admin'), 1::bigint,
  'groupe : un nouvel admin est désigné'
);
select tests.ok(
  (select created_by is null from public.conversations where id = :'grp'),
  'groupe : created_by anonymisé'
);

select tests.login('bob');
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'dm'), 1, 'DM : il ne reste que les messages de bob');
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'tu es là ?'),
  '%row-level security%', 'DM avec un compte supprimé : envoi impossible'
);
select tests.logout();

rollback;
