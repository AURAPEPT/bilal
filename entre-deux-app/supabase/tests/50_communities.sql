-- =============================================================================
-- Scénario 50 : communautés publiques / privées, adhésion, rôles, modération,
-- transmission de propriété, suppression
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');
select tests.create_user('eve');
select tests.create_user('newbie', false);

-- -----------------------------------------------------------------------------
-- Création
-- -----------------------------------------------------------------------------
select tests.login('alice');
select public.create_community('boulot-lyon', 'Boulot Lyon', 'Les plans taff du coin') as pub \gset
select public.create_community('cercle-prive', 'Cercle privé', '', 'private') as priv \gset
select tests.is(
  (select owner_id from public.communities where id = :'pub'), tests.uid('alice'),
  'create_community : le créateur est owner_id'
);
select tests.rows(
  format($q$select 1 from public.community_members where community_id = %L and user_id = %L and role = 'owner' and status = 'active'$q$,
         :'pub', tests.uid('alice')),
  1, 'create_community : le créateur est membre actif avec le rôle owner'
);
select tests.is((select member_count from public.communities where id = :'pub'), 1, 'member_count = 1 à la création');
select tests.throws(
  $q$select public.create_community(' Boulot-Lyon ', 'Doublon')$q$,
  'slug_taken', 'slug déjà pris (après normalisation) : slug_taken'
);
select tests.throws(
  $q$select public.create_community('a b', 'Slug invalide')$q$,
  '%communities_slug_format%', 'slug au mauvais format refusé'
);
select tests.throws(
  format('select public.create_community(%L, %L)', 'nom-trop-long', repeat('n', 51)),
  '%communities_name_length%', 'nom de plus de 50 caractères refusé'
);
select tests.throws(
  $q$insert into public.communities (slug, name) values ('en-direct', 'En direct')$q$,
  '%permission denied%', 'création directe (sans RPC) interdite'
);
select tests.throws(
  format($q$insert into public.community_members (community_id, user_id, role, status) values (%L, %L, 'owner', 'active')$q$,
         :'priv', tests.uid('bob')),
  '%permission denied%', 'adhésion directe (sans RPC) interdite'
);
select tests.logout();

select tests.login('newbie');
select tests.throws(format('select public.join_community(%L)', :'pub'), 'not_onboarded', 'un compte non onboardé ne peut pas rejoindre');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Adhésion : publique => active, privée => pending
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.is(public.join_community(:'pub')::text, 'active', 'communauté publique : adhésion immédiate');
select tests.is(public.join_community(:'pub')::text, 'active', 'join_community est idempotent');
select tests.throws('select public.join_community(gen_random_uuid())', 'not_found', 'communauté inexistante : not_found');
insert into public.posts (body, category, community_id) values ('Bonjour la commu', 'discut', :'pub') returning id as p_bob_pub \gset
select tests.throws(
  format($q$insert into public.posts (body, category, visibility, community_id) values ('x', 'tip', 'friends', %L)$q$, :'pub'),
  '%posts_community_visibility%', 'un post de communauté ne peut pas être « friends »'
);
select tests.throws(
  format($q$insert into public.posts (body, category, community_id) values ('intrus', 'tip', %L)$q$, :'priv'),
  '%row-level security%', 'impossible de publier dans une communauté dont on n''est pas membre'
);
select tests.logout();

select tests.login('dave');
select tests.rows('select 1 from public.communities', 2, 'les communautés (nom, description) sont visibles de tous les membres connectés');
select tests.rows(
  format('select 1 from public.posts where id = %L', :'p_bob_pub'),
  1, 'les posts d''une communauté publique sont visibles de tous'
);
select tests.is(
  (select count(*) from public.feed_page() where community_id is not null), 0::bigint,
  'feed_page n''inclut pas les posts de communautés'
);
select tests.rows(
  format('select 1 from public.community_members where community_id = %L', :'pub'),
  0, 'la liste des membres est réservée aux membres actifs'
);
select tests.is(public.join_community(:'pub')::text, 'active', 'dave rejoint la communauté publique');
insert into public.posts (body, category, community_id) values ('Post de dave', 'tip', :'pub') returning id as p_dave_pub \gset
select tests.is(public.join_community(:'priv')::text, 'pending', 'communauté privée : demande en attente');
select tests.logout();

select tests.login('carol');
select tests.is(public.join_community(:'priv')::text, 'pending', 'carol demande à rejoindre la communauté privée');
select tests.rows(
  format('select 1 from public.community_members where community_id = %L', :'priv'),
  1, 'un membre en attente ne voit que sa propre ligne'
);
select tests.affects(
  format($q$update public.community_members set status = 'active' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  0, 'impossible de s''auto-approuver'
);
select tests.affects(
  format($q$update public.community_members set role = 'owner' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  0, 'impossible de s''attribuer un rôle'
);
select tests.throws(
  format($q$insert into public.posts (body, category, community_id) values ('pas encore membre', 'tip', %L)$q$, :'priv'),
  '%row-level security%', 'un membre en attente ne peut pas publier'
);
select tests.logout();

select tests.login('alice');
insert into public.posts (body, category, community_id) values ('Réservé au cercle', 'moral', :'priv') returning id as p_priv \gset
select tests.rows(
  format($q$select 1 from public.notifications where type = 'community_request' and entity_id = %L$q$, :'priv'),
  2, 'l''owner est notifié des demandes d''adhésion'
);
select tests.logout();

select tests.login('carol');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_priv'), 0, 'communauté privée : posts invisibles d''un membre en attente');
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_priv', 'je peux ?'),
  '%row-level security%', 'communauté privée : un non-membre ne peut pas commenter'
);
select tests.logout();

select tests.login('eve');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_priv'), 0, 'communauté privée : posts invisibles des non-membres');
select tests.logout();

-- bob (membre d'une autre communauté) ne peut pas approuver.
select tests.login('bob');
select tests.affects(
  format($q$update public.community_members set status = 'active' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  0, 'un non-membre ne peut pas approuver une demande'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Approbation, rôles
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.affects(
  format($q$update public.community_members set status = 'active' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  1, 'l''owner approuve la demande de carol'
);
select tests.is((select member_count from public.communities where id = :'priv'), 2, 'member_count incrémenté à l''approbation');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'community_request' and entity_id = %L and actor_id = %L$q$,
         :'priv', tests.uid('carol')),
  0, 'la notification de demande disparaît après approbation'
);
select tests.affects(
  format($q$update public.community_members set role = 'admin' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  1, 'l''owner nomme carol admin'
);
select tests.throws(
  format($q$update public.community_members set role = 'admin' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('alice')),
  'forbidden', 'l''owner ne peut pas changer son propre rôle'
);
select tests.throws(
  format($q$update public.community_members set role = 'owner' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  'forbidden', 'impossible de nommer un second owner'
);
select tests.throws(
  format($q$update public.community_members set status = 'pending' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('carol')),
  'forbidden', 'impossible de repasser un membre actif en attente'
);
select tests.throws(
  format($q$update public.community_members set role = 'admin' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('dave')),
  'forbidden', 'un membre en attente ne peut pas être nommé admin'
);
select tests.throws(
  format('update public.communities set owner_id = %L where id = %L', tests.uid('carol'), :'priv'),
  '%permission denied%', 'owner_id non modifiable directement'
);
select tests.throws(
  format('update public.communities set member_count = 1000 where id = %L', :'priv'),
  '%permission denied%', 'member_count non modifiable'
);
select tests.throws(
  format($q$update public.communities set slug = 'nouveau-slug' where id = %L$q$, :'priv'),
  '%permission denied%', 'slug non modifiable'
);
select tests.logout();

select tests.login('carol');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_priv'), 1, 'membre approuvé : posts de la communauté privée visibles');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'community_approved' and entity_id = %L$q$, :'priv'),
  1, 'carol est notifiée de son approbation'
);
select tests.rows(
  format('select 1 from public.community_members where community_id = %L', :'priv'),
  3, 'membre actif : voit la liste des membres (y compris les demandes)'
);
-- carol (admin) approuve dave, puis l'exclut.
select tests.affects(
  format($q$update public.community_members set status = 'active' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('dave')),
  1, 'un admin peut approuver une demande'
);
select tests.throws(
  format($q$update public.community_members set role = 'admin' where community_id = %L and user_id = %L$q$, :'priv', tests.uid('dave')),
  'forbidden', 'un admin ne peut pas nommer d''admin (réservé à l''owner)'
);
select tests.affects(
  format('update public.communities set description = %L where id = %L', 'Entre nous', :'priv'),
  1, 'un admin peut modifier la description'
);
select tests.affects(
  format('delete from public.community_members where community_id = %L and user_id = %L', :'priv', tests.uid('alice')),
  0, 'un admin ne peut pas exclure l''owner'
);
select tests.affects(
  format('delete from public.communities where id = %L', :'priv'),
  0, 'un admin ne peut pas supprimer la communauté'
);
select tests.affects(
  format('delete from public.community_members where community_id = %L and user_id = %L', :'priv', tests.uid('dave')),
  1, 'un admin peut exclure un membre'
);
select tests.logout();

select tests.login('dave');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_priv'), 0, 'membre exclu : plus d''accès aux posts privés');
-- Membre simple de la communauté publique : pas de modération.
select tests.affects(
  format('delete from public.posts where id = %L', :'p_bob_pub'),
  0, 'un membre simple ne peut pas supprimer le post d''un autre'
);
select tests.affects(
  format('update public.communities set name = %L where id = %L', 'Piraté', :'pub'),
  0, 'un membre simple ne peut pas modifier la communauté'
);
select tests.logout();

-- Modération : l'owner supprime un post de sa communauté.
select tests.login('alice');
select tests.affects(
  format('delete from public.posts where id = %L', :'p_dave_pub'),
  1, 'l''owner peut supprimer un post de sa communauté'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Départ du dernier owner : transmission ; dernier membre : suppression
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.affects(
  format('delete from public.community_members where community_id = %L and user_id = auth.uid()', :'priv'),
  1, 'l''owner peut quitter sa communauté'
);
select tests.logout();
select tests.login('carol');
select tests.is(
  (select owner_id from public.communities where id = :'priv'), tests.uid('carol'),
  'propriété transmise au plus ancien admin'
);
select tests.is(public.my_community_role(:'priv')::text, 'owner', 'l''héritier a le rôle owner');
select tests.affects(
  format('delete from public.community_members where community_id = %L and user_id = auth.uid()', :'priv'),
  1, 'le dernier membre quitte la communauté'
);
select tests.rows(format('select 1 from public.communities where id = %L', :'priv'), 0, 'communauté sans membre actif supprimée');
select tests.logout();
select tests.ok(
  not exists (select 1 from public.posts where id = :'p_priv'),
  'les posts de la communauté supprimée disparaissent'
);

-- Communauté publique : alice part, bob (plus ancien membre actif) hérite.
-- (Tout est créé dans la même transaction : on vieillit l'adhésion de dave à la main,
--  triggers désactivés, pour rendre l'ordre d'ancienneté déterministe.)
set local session_replication_role = replica;
update public.community_members set created_at = created_at + interval '1 second'
where community_id = :'pub' and user_id = tests.uid('dave');
set local session_replication_role = origin;
select tests.login('alice');
select tests.affects(
  format('delete from public.community_members where community_id = %L and user_id = auth.uid()', :'pub'),
  1, 'alice quitte la communauté publique'
);
select tests.logout();
select tests.login('bob');
select tests.is(public.my_community_role(:'pub')::text, 'owner', 'sans admin : le plus ancien membre actif hérite');
select tests.is((select member_count from public.communities where id = :'pub'), 2, 'member_count suit les départs');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Privée -> publique : les demandes en attente sont acceptées ; annulation
-- -----------------------------------------------------------------------------
select tests.login('bob');
select public.create_community('bob-prive', 'Chez bob', '', 'private') as bobc \gset
select tests.logout();
select tests.login('eve');
select tests.is(public.join_community(:'bobc')::text, 'pending', 'eve demande à rejoindre');
select tests.logout();
select tests.login('carol');
select tests.is(public.join_community(:'bobc')::text, 'pending', 'carol demande à rejoindre');
select tests.affects(
  format('delete from public.community_members where community_id = %L and user_id = auth.uid()', :'bobc'),
  1, 'carol annule sa demande'
);
select tests.logout();
select tests.login('bob');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'community_request' and actor_id = %L$q$, tests.uid('carol')),
  0, 'la notification d''une demande annulée disparaît'
);
select tests.affects(
  format($q$update public.communities set visibility = 'public' where id = %L$q$, :'bobc'),
  1, 'l''owner rend la communauté publique'
);
select tests.is((select member_count from public.communities where id = :'bobc'), 2, 'les demandes en attente sont acceptées');
select tests.logout();
select tests.login('eve');
select tests.is(public.is_community_member(:'bobc', auth.uid()), true, 'eve est désormais membre active');
select tests.is(
  public.is_community_member(:'bobc', tests.uid('bob')), null::boolean,
  'is_community_member ne répond pas pour un tiers'
);
select tests.logout();

-- L'owner supprime sa communauté.
select tests.login('bob');
select tests.affects(format('delete from public.communities where id = %L', :'bobc'), 1, 'l''owner peut supprimer sa communauté');
select tests.logout();
select tests.ok(
  not exists (select 1 from public.community_members where community_id = :'bobc'),
  'suppression de la communauté : adhésions supprimées'
);

rollback;
