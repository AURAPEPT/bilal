-- =============================================================================
-- Scénario 70 : Storage — buckets, écriture dans son dossier uniquement,
-- lecture conditionnelle (post visible / membre de la conversation)
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');

insert into public.friendships (requester_id, addressee_id, status, responded_at)
values (tests.uid('alice'), tests.uid('bob'), 'accepted', now());

select tests.uid('alice') || '/' || gen_random_uuid() || '.webp' as alice_avatar \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as alice_post_img \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.mp4' as alice_orphan_vid \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.png' as alice_msg_img \gset
select tests.uid('bob') || '/' || gen_random_uuid() || '.jpg' as bob_file \gset

-- -----------------------------------------------------------------------------
-- Configuration des buckets
-- -----------------------------------------------------------------------------
select tests.ok(
  (select public and file_size_limit = 2 * 1024 * 1024
          and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
   from storage.buckets where id = 'avatars'),
  'bucket avatars : public, 2 Mo, jpeg/png/webp'
);
select tests.ok(
  (select not public and file_size_limit = 50 * 1024 * 1024
          and allowed_mime_types @> array['image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
   from storage.buckets where id = 'post-media'),
  'bucket post-media : privé, 50 Mo, images + vidéos'
);
select tests.ok(
  (select not public and file_size_limit = 10 * 1024 * 1024
          and not exists (select 1 from unnest(allowed_mime_types) m where m not like 'image/%')
   from storage.buckets where id = 'message-media'),
  'bucket message-media : privé, 10 Mo, images uniquement'
);
select tests.ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'ALL')
  ),
  'aucune politique UPDATE sur storage.objects (fichiers non remplaçables)'
);

-- -----------------------------------------------------------------------------
-- Écriture : uniquement dans son propre dossier, noms contrôlés
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.lives(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'avatars', :'alice_avatar'),
  'avatar envoyé dans son dossier'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'avatars', tests.uid('bob') || '/' || gen_random_uuid() || '.jpg'),
  '%row-level security%', 'avatars : écriture dans le dossier de quelqu''un d''autre refusée'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'avatars', tests.uid('alice') || '/' || gen_random_uuid() || '.gif'),
  '%row-level security%', 'avatars : extension non autorisée refusée'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'avatars', tests.uid('alice') || '/photo.jpg'),
  '%row-level security%', 'avatars : nom de fichier libre refusé (uuid obligatoire)'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'post-media', tests.uid('alice') || '/../' || tests.uid('bob') || '/x.jpg'),
  '%row-level security%', 'post-media : chemin avec « .. » refusé'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'post-media', :'bob_file'),
  '%row-level security%', 'post-media : écriture dans le dossier de quelqu''un d''autre refusée'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'post-media', tests.uid('alice') || '/' || gen_random_uuid() || '.exe'),
  '%row-level security%', 'post-media : extension non autorisée refusée'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'message-media', tests.uid('alice') || '/' || gen_random_uuid() || '.mp4'),
  '%row-level security%', 'message-media : vidéo refusée'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'autre-bucket', tests.uid('alice') || '/' || gen_random_uuid() || '.jpg'),
  '%row-level security%', 'bucket inconnu : écriture refusée'
);
select tests.lives(
  format('insert into storage.objects (bucket_id, name) values (%L, %L), (%L, %L), (%L, %L)',
         'post-media', :'alice_post_img', 'post-media', :'alice_orphan_vid', 'message-media', :'alice_msg_img'),
  'post-media et message-media : envoi dans son dossier'
);
-- Vérifiés par le serveur (registre des médias, migration 8) avant d'être rattachés.
select tests.verify_media('post-media', :'alice_post_img');
select tests.verify_media('message-media', :'alice_msg_img');
-- Le fichier image est rattaché à un post « friends » ; la vidéo n'est rattachée à rien.
insert into public.posts (body, category, visibility) values ('Ma tenue pour l''entretien', 'moral', 'friends')
  returning id as p_friends \gset
insert into public.post_media (post_id, path, kind) values (:'p_friends', :'alice_post_img', 'image');
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
insert into public.messages (conversation_id, media_path, media_kind) values (:'dm', :'alice_msg_img', 'image');
select tests.affects(
  format('update storage.objects set name = %L where name = %L', tests.uid('alice') || '/' || gen_random_uuid() || '.webp', :'alice_avatar'),
  0, 'aucun remplacement / renommage de fichier (pas de politique UPDATE)'
);
select tests.rows(
  format('select 1 from storage.objects where name in (%L, %L, %L)', :'alice_post_img', :'alice_orphan_vid', :'alice_msg_img'),
  3, 'le propriétaire lit tous ses fichiers'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Lecture : bob (ami, membre de la conversation)
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.lives(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'post-media', :'bob_file'),
  'bob envoie un fichier dans son dossier'
);
select tests.rows(
  format('select 1 from storage.objects where name = %L', :'alice_avatar'),
  0, 'avatars : un membre ne liste pas le dossier d''un autre (lecture par l''URL publique)'
);
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_post_img'), 1, 'un ami lit le média d''un post « friends » visible');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_msg_img'), 1, 'un membre de la conversation lit la photo du message');
select tests.rows(
  format('select 1 from storage.objects where name = %L', :'alice_orphan_vid'),
  0, 'un fichier rattaché à aucun post n''est lisible que par son propriétaire'
);
select tests.affects(
  format('delete from storage.objects where name = %L', :'alice_post_img'),
  0, 'impossible de supprimer le fichier de quelqu''un d''autre'
);
select tests.affects(
  format('delete from storage.objects where name = %L', :'alice_avatar'),
  0, 'impossible de supprimer l''avatar de quelqu''un d''autre'
);
select tests.throws(
  format('insert into public.post_media (post_id, path, kind) values (%L, %L, %L)', :'p_friends', :'alice_orphan_vid', 'video'),
  '%row-level security%', 'impossible de rattacher le fichier d''un autre à un post'
);
select tests.throws(
  format('insert into public.messages (conversation_id, media_path, media_kind) values (%L, %L, %L)', :'dm', :'alice_orphan_vid', 'image'),
  '%row-level security%', 'impossible d''envoyer en message le fichier de quelqu''un d''autre'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Lecture : carol (non-amie, hors conversation)
-- -----------------------------------------------------------------------------
select tests.login('carol');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_post_img'), 0, 'un non-ami ne lit pas le média d''un post « friends »');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_msg_img'), 0, 'un non-membre ne lit pas la photo d''un message');
select tests.rows(format('select 1 from storage.objects where name = %L', :'bob_file'), 0, 'les fichiers non rattachés des autres sont illisibles');
select tests.is(public.can_read_post_media(:'alice_post_img'), false, 'can_read_post_media = faux pour un non-ami');
select tests.is(public.can_read_message_media(:'alice_msg_img'), false, 'can_read_message_media = faux pour un non-membre');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Le post devient public : carol lit le média ; puis il est supprimé : plus personne
-- -----------------------------------------------------------------------------
select tests.login('alice');
update public.posts set visibility = 'public' where id = :'p_friends';
select tests.logout();
select tests.login('carol');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_post_img'), 1, 'post devenu public : média lisible par tous les membres');
select tests.logout();

-- Blocage : plus aucun média lisible entre alice et bob.
select tests.login('alice');
select public.block_user(tests.uid('bob'));
select tests.logout();
select tests.login('bob');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_post_img'), 0, 'blocage : médias des posts du bloqueur illisibles');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_msg_img'), 0, 'blocage : photos de messages du bloqueur illisibles');
select tests.logout();
select tests.login('alice');
select public.unblock_user(tests.uid('bob'));
delete from public.posts where id = :'p_friends';
select tests.affects(
  format('delete from storage.objects where name = %L', :'alice_post_img'),
  1, 'le propriétaire supprime son fichier'
);
select tests.logout();
select tests.login('carol');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_post_img'), 0, 'post et fichier supprimés : plus rien à lire');
select tests.logout();

rollback;
