-- =============================================================================
-- Scénario 30 : posts, visibilité « friends », likes, commentaires, médias, fil
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');

-- alice et bob sont amis (préparé en superutilisateur).
insert into public.friendships (requester_id, addressee_id, status, responded_at)
values (tests.uid('alice'), tests.uid('bob'), 'accepted', now());

select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as alice_img \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.mp4' as alice_vid \gset
select tests.uid('bob') || '/' || gen_random_uuid() || '.jpg' as bob_img \gset
-- Fichiers vérifiés par le serveur (registre des médias, migration 8).
select tests.verify_media('post-media', :'alice_img');
select tests.verify_media('post-media', :'alice_vid');
select tests.verify_media('post-media', :'bob_img');

-- -----------------------------------------------------------------------------
-- Publication
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into public.posts (body, category) values ('Astuce CV : une page suffit', 'tip')
  returning id as p_public \gset
insert into public.posts (body, category, visibility) values ('Entretien demain, je stresse', 'moral', 'friends')
  returning id as p_friends \gset
select tests.is(
  (select author_id from public.posts where id = :'p_public'), tests.uid('alice'),
  'author_id vaut auth.uid() par défaut'
);
select tests.is(
  (select visibility::text from public.posts where id = :'p_public'), 'public',
  'visibilité « public » par défaut'
);
select tests.throws(
  format('insert into public.posts (author_id, body, category) values (%L, %L, %L)', tests.uid('bob'), 'usurpation', 'tip'),
  '%row-level security%', 'impossible de publier au nom de quelqu''un d''autre'
);
select tests.throws(
  $q$insert into public.posts (body, category, like_count) values ('x', 'tip', 1000)$q$,
  '%permission denied%', 'impossible de fixer like_count à la création'
);
select tests.throws(
  $q$insert into public.posts (body, category, created_at) values ('x', 'tip', '2020-01-01')$q$,
  '%permission denied%', 'impossible d''antidater un post'
);
select tests.throws(
  format('insert into public.posts (body, category) values (%L, %L)', repeat('a', 1001), 'tip'),
  '%posts_body_length%', 'post de plus de 1000 caractères refusé'
);
select tests.throws(
  $q$insert into public.posts (body, category) values ('x', 'pub')$q$,
  '%invalid input value for enum%', 'catégorie inconnue refusée'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Ami : voit tout, like et commente
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.rows(
  format('select 1 from public.posts where id in (%L, %L)', :'p_public', :'p_friends'),
  2, 'un ami voit le post public et le post « friends »'
);
select tests.is((select count(*) from public.feed_page()), 2::bigint, 'feed_page : un ami reçoit les 2 posts');
select tests.is(
  (select count(*) from public.feed_page(only_friends => true)), 2::bigint,
  'feed_page(only_friends) : les posts des amis'
);
-- Pagination exacte (les deux posts ont le même created_at : même transaction).
select id as first_id, created_at as first_at from public.feed_page(max => 1) \gset
select tests.is(
  (select count(*) from public.feed_page(before => :'first_at', max => 10, before_id => :'first_id')), 1::bigint,
  'feed_page : le curseur (created_at, id) ne saute aucun post'
);
select tests.ok(
  not exists (select 1 from public.feed_page(before => :'first_at', before_id => :'first_id') where id = :'first_id'),
  'feed_page : le curseur ne renvoie pas le dernier post déjà affiché'
);
select tests.is((select count(*) from public.feed_page(category => 'tip')), 1::bigint, 'feed_page(category) : filtre par catégorie');
select tests.is(
  (select count(*) from public.feed_page(only_friends => true, category => 'moral')), 1::bigint,
  'feed_page(only_friends, category) : amis ET catégorie, côté base'
);
select tests.is((select count(*) from public.feed_page(category => 'sortie')), 0::bigint, 'feed_page(category) : catégorie vide');
insert into public.post_likes (post_id) values (:'p_friends');
insert into public.comments (post_id, body) values (:'p_friends', 'Tu vas gérer !') returning id as c_bob \gset
select tests.throws(
  format('insert into public.post_media (post_id, path, kind) values (%L, %L, %L)', :'p_public', :'bob_img', 'image'),
  '%row-level security%', 'impossible d''ajouter un média au post de quelqu''un d''autre'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Non-ami : ne voit pas le post « friends » ni ce qui s'y rattache
-- -----------------------------------------------------------------------------
select tests.login('carol');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_public'), 1, 'un non-ami voit le post public');
select tests.rows(format('select 1 from public.posts where id = %L', :'p_friends'), 0, 'un non-ami ne voit PAS le post « friends »');
select tests.is((select count(*) from public.feed_page()), 1::bigint, 'feed_page : un non-ami ne reçoit que le post public');
select tests.is(
  (select count(*) from public.feed_page(only_friends => true)), 0::bigint,
  'feed_page(only_friends) : rien pour un non-ami'
);
select tests.is(public.can_view_post(:'p_friends'), false, 'can_view_post(post « friends ») = faux pour un non-ami');
select tests.is(public.can_view_post(gen_random_uuid()), false, 'can_view_post(post inexistant) = faux');
select tests.rows(
  format('select 1 from public.comments where post_id = %L', :'p_friends'),
  0, 'les commentaires d''un post « friends » sont invisibles aux non-amis'
);
select tests.rows(
  format('select 1 from public.post_likes where post_id = %L', :'p_friends'),
  0, 'les likes d''un post « friends » sont invisibles aux non-amis'
);
select tests.throws(
  format('insert into public.post_likes (post_id) values (%L)', :'p_friends'),
  '%row-level security%', 'un non-ami ne peut pas liker un post « friends »'
);
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_friends', 'coucou'),
  '%row-level security%', 'un non-ami ne peut pas commenter un post « friends »'
);
select tests.affects(
  format('update public.posts set body = %L where id = %L', 'piraté', :'p_public'),
  0, 'un tiers ne peut pas modifier le post d''alice'
);
select tests.affects(
  format('delete from public.posts where id = %L', :'p_public'),
  0, 'un tiers ne peut pas supprimer le post d''alice'
);
select tests.affects(
  format('delete from public.comments where id = %L', :'c_bob'),
  0, 'un tiers ne peut pas supprimer le commentaire de quelqu''un d''autre'
);
insert into public.comments (post_id, body) values (:'p_public', 'Merci pour l''astuce') returning id as c_carol \gset
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_public', '   '),
  '%comments_body_length%', 'commentaire vide refusé'
);
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_public', repeat('a', 501)),
  '%comments_body_length%', 'commentaire de plus de 500 caractères refusé'
);
select tests.throws(
  format('insert into public.comments (post_id, author_id, body) values (%L, %L, %L)', :'p_public', tests.uid('bob'), 'usurpation'),
  '%row-level security%', 'impossible de commenter au nom de quelqu''un d''autre'
);
select tests.throws(
  format('insert into public.post_likes (post_id, user_id) values (%L, %L)', :'p_public', tests.uid('bob')),
  '%row-level security%', 'impossible de liker au nom de quelqu''un d''autre'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Auteur : compteurs, notifications, colonnes protégées, modération de ses posts
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.is((select like_count from public.posts where id = :'p_friends'), 1, 'like_count incrémenté par trigger');
select tests.is((select comment_count from public.posts where id = :'p_friends'), 1, 'comment_count incrémenté par trigger');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'post_like' and entity_id = %L and actor_id = %L$q$,
         :'p_friends', tests.uid('bob')),
  1, 'alice est notifiée du like de bob'
);
select tests.rows(
  format($q$select 1 from public.notifications where type = 'post_comment' and entity_id = %L and actor_id = %L$q$,
         :'p_public', tests.uid('carol')),
  1, 'alice est notifiée du commentaire de carol'
);
select tests.throws(
  format('update public.posts set like_count = 999 where id = %L', :'p_public'),
  '%permission denied%', 'like_count non modifiable par le client'
);
select tests.throws(
  format('update public.posts set author_id = %L where id = %L', tests.uid('bob'), :'p_public'),
  '%permission denied%', 'author_id non modifiable'
);
select tests.throws(
  format($q$update public.posts set created_at = now() - interval '1 year' where id = %L$q$, :'p_public'),
  '%permission denied%', 'created_at non modifiable'
);
select tests.throws(
  format('update public.posts set edited_at = null where id = %L', :'p_public'),
  '%permission denied%', 'edited_at géré par le serveur'
);
select tests.throws(
  format('update public.posts set community_id = gen_random_uuid() where id = %L', :'p_public'),
  '%permission denied%', 'impossible de déplacer un post vers une communauté'
);
select tests.affects(
  format('update public.posts set body = %L where id = %L', 'Astuce CV : une page, pas plus', :'p_public'),
  1, 'l''auteur peut modifier son post'
);
select tests.ok(
  (select edited_at is not null from public.posts where id = :'p_public'),
  'edited_at renseigné après modification'
);
select tests.affects(
  format('delete from public.comments where id = %L', :'c_carol'),
  1, 'l''auteur du post peut supprimer un commentaire sur son post'
);
select tests.is((select comment_count from public.posts where id = :'p_public'), 0, 'comment_count décrémenté');
insert into public.post_likes (post_id) values (:'p_public');
select tests.rows(
  format($q$select 1 from public.notifications where actor_id = %L$q$, tests.uid('alice')),
  0, 'aucune notification pour une action sur son propre post'
);
select tests.throws(
  format('insert into public.post_likes (post_id) values (%L)', :'p_public'),
  '%duplicate key%', 'un seul like par personne et par post'
);
select tests.logout();

-- bob retire son like : compteur et notification suivent.
select tests.login('bob');
select tests.affects(format('delete from public.post_likes where post_id = %L', :'p_friends'), 1, 'bob retire son like');
select tests.logout();
select tests.login('alice');
select tests.is((select like_count from public.posts where id = :'p_friends'), 0, 'like_count décrémenté');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'post_like' and entity_id = %L$q$, :'p_friends'),
  0, 'la notification de like disparaît avec le like'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Médias de post
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into public.post_media (post_id, path, kind, width, height) values (:'p_friends', :'alice_img', 'image', 800, 600);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 1)', :'p_friends', :'alice_vid', 'video'),
  'invalid_media', 'une vidéo ne peut pas accompagner des photos'
);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 1)', :'p_friends', :'bob_img', 'image'),
  '%row-level security%', 'un média doit être dans le dossier de son auteur'
);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 4)',
         :'p_friends', tests.uid('alice') || '/' || gen_random_uuid() || '.jpg', 'image'),
  '%post_media_position_range%', '4 photos maximum (positions 0 à 3)'
);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 0)',
         :'p_friends', tests.uid('alice') || '/' || gen_random_uuid() || '.jpg', 'image'),
  '%post_media_position_key%', 'deux médias ne peuvent pas occuper la même position'
);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 1)',
         :'p_friends', tests.uid('alice') || '/' || gen_random_uuid() || '.mp4', 'image'),
  '%post_media_kind_matches_path%', 'le type de média doit correspondre à l''extension'
);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 1)',
         :'p_friends', tests.uid('alice') || '/../secret.jpg', 'image'),
  '%post_media_path_format%', 'chemin de média invalide refusé'
);
insert into public.posts (body, category) values ('Ma journée en vidéo', 'discut') returning id as p_video \gset
insert into public.post_media (post_id, path, kind) values (:'p_video', :'alice_vid', 'video');
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 1)',
         :'p_video', tests.uid('alice') || '/' || gen_random_uuid() || '.png', 'image'),
  'invalid_media', 'une vidéo doit être le seul média du post'
);
select tests.logout();

select tests.login('bob');
select tests.rows(
  format('select 1 from public.post_media where post_id = %L', :'p_friends'),
  1, 'un ami voit les médias du post « friends »'
);
select tests.logout();
select tests.login('carol');
select tests.rows(
  format('select 1 from public.post_media where post_id = %L', :'p_friends'),
  0, 'un non-ami ne voit pas les médias du post « friends »'
);
select tests.affects(
  format('delete from public.post_media where post_id = %L', :'p_video'),
  0, 'un tiers ne peut pas supprimer les médias d''un autre'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Visibilité changée, puis suppression
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.affects(
  format($q$update public.posts set visibility = 'friends' where id = %L$q$, :'p_public'),
  1, 'l''auteur peut restreindre son post aux amis'
);
select tests.logout();
select tests.login('carol');
select tests.rows(
  format('select 1 from public.posts where id = %L', :'p_public'),
  0, 'post repassé en « friends » : invisible des non-amis'
);
select tests.logout();

select tests.login('alice');
select tests.affects(format('delete from public.posts where id = %L', :'p_friends'), 1, 'l''auteur peut supprimer son post');
select tests.rows(
  format('select 1 from public.post_media where post_id = %L', :'p_friends'),
  0, 'les médias du post supprimé disparaissent (cascade)'
);
select tests.rows(
  format('select 1 from public.notifications where entity_id = %L', :'p_friends'),
  0, 'les notifications du post supprimé disparaissent'
);
select tests.logout();
select tests.login('bob');
select tests.rows(
  format('select 1 from public.comments where id = %L', :'c_bob'),
  0, 'les commentaires du post supprimé disparaissent (cascade)'
);
select tests.logout();

rollback;
