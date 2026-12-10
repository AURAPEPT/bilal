-- =============================================================================
-- Scénario 99 : API mobile (migration 8)
--   - registre des médias vérifiés : refus d'un fichier non vérifié, d'un autre membre,
--     d'un autre bucket, d'un autre type ; fichier inscrit non remplaçable ; empreinte ;
--     purge ; limite de 120 vérifications par heure ; RPC réservées au serveur ;
--   - filtre de contenu : refus, leetspeak, accents, séparateurs, répétitions, faux
--     positifs évités, service_role non filtré, liste illisible par les membres.
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');

insert into public.friendships (requester_id, addressee_id, status, responded_at)
values (tests.uid('alice'), tests.uid('bob'), 'accepted', now()),
       (tests.uid('alice'), tests.uid('carol'), 'accepted', now()),
       (tests.uid('alice'), tests.uid('dave'), 'accepted', now());

select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as a_raw \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as a_ok \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as a_other_bucket \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as a_fake_kind \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.png' as a_msg \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.webp' as a_avatar \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as a_swap \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as a_del \gset
select tests.uid('bob') || '/' || gen_random_uuid() || '.webp' as b_avatar \gset

-- -----------------------------------------------------------------------------
-- Registre : refus d'un fichier non vérifié, acceptation après vérification
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into storage.objects (bucket_id, name) values ('post-media', :'a_raw'), ('post-media', :'a_ok');
insert into public.posts (body, category) values ('Post avec photo', 'tip') returning id as p_alice \gset
select tests.throws(
  format('insert into public.post_media (post_id, path, kind) values (%L, %L, %L)', :'p_alice', :'a_raw', 'image'),
  'invalid_media', 'post : un fichier envoyé mais non vérifié est refusé'
);
select tests.verify_media('post-media', :'a_ok');
select tests.lives(
  format('insert into public.post_media (post_id, path, kind) values (%L, %L, %L)', :'p_alice', :'a_ok', 'image'),
  'post : un fichier vérifié est accepté'
);

-- Autre bucket : inscrit dans post-media, envoyé aussi dans message-media sous le même nom.
select tests.verify_media('post-media', :'a_other_bucket');
insert into storage.objects (bucket_id, name) values ('message-media', :'a_other_bucket');
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
select tests.throws(
  format('insert into public.messages (conversation_id, media_path, media_kind) values (%L, %L, %L)', :'dm', :'a_other_bucket', 'image'),
  'invalid_media', 'message : un fichier vérifié pour un autre bucket est refusé'
);
insert into storage.objects (bucket_id, name) values ('message-media', :'a_msg');
select tests.throws(
  format('insert into public.messages (conversation_id, media_path, media_kind) values (%L, %L, %L)', :'dm', :'a_msg', 'image'),
  'invalid_media', 'message : une photo non vérifiée est refusée'
);
select tests.verify_media('message-media', :'a_msg');
select tests.lives(
  format('insert into public.messages (conversation_id, media_path, media_kind) values (%L, %L, %L)', :'dm', :'a_msg', 'image'),
  'message : une photo vérifiée est acceptée'
);

-- Avatar de profil.
insert into storage.objects (bucket_id, name) values ('avatars', :'a_avatar');
select tests.throws(
  format('update public.profiles set avatar_path = %L where id = auth.uid()', :'a_avatar'),
  'invalid_media', 'profil : un avatar non vérifié est refusé'
);
select tests.verify_media('avatars', :'a_avatar');
select tests.affects(
  format('update public.profiles set avatar_path = %L where id = auth.uid()', :'a_avatar'),
  1, 'profil : un avatar vérifié est accepté'
);
select tests.affects(
  $q$update public.profiles set bio = 'Nouvelle bio' where id = auth.uid()$q$,
  1, 'profil : mise à jour sans changer d''avatar'
);
select tests.logout();

-- Autre propriétaire : la photo vérifiée de bob ne peut pas devenir l'avatar du groupe d'alice.
select tests.login('bob');
insert into storage.objects (bucket_id, name) values ('avatars', :'b_avatar');
select tests.verify_media('avatars', :'b_avatar');
select tests.logout();
select tests.login('alice');
select public.create_community('groupe-mobile', 'Groupe mobile') as commu \gset
select tests.throws(
  format('update public.communities set avatar_path = %L where id = %L', :'b_avatar', :'commu'),
  'invalid_media', 'groupe : le fichier vérifié d''un autre membre est refusé'
);
select tests.lives(
  format('update public.communities set avatar_path = %L where id = %L', :'a_avatar', :'commu'),
  'groupe : son propre avatar vérifié est accepté'
);
select tests.logout();

-- Type réel : inscrit comme vidéo (contenu MP4 sous une extension .jpg), refusé comme image.
insert into storage.objects (bucket_id, name, version) values ('post-media', :'a_fake_kind', 'v1');
select o.id as fk_id, o.version as fk_version from storage.objects o where o.name = :'a_fake_kind' \gset
select tests.login_service();
select tests.is(
  public.register_verified_media(tests.uid('alice'), 'post-media', jsonb_build_array(jsonb_build_object(
    'name', :'a_fake_kind', 'kind', 'video', 'mime', 'video/mp4', 'object_id', :'fk_id', 'object_version', :'fk_version'))),
  1, 'register_verified_media inscrit le type réel'
);
select tests.logout();
select tests.login('alice');
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 1)', :'p_alice', :'a_fake_kind', 'image'),
  'invalid_media', 'post : un fichier dont le type réel diffère est refusé'
);
select tests.logout();

-- Le serveur (sans session de membre) n'est pas concerné.
select tests.login_service();
select tests.lives(
  format('insert into public.post_media (post_id, owner_id, path, kind, position) values (%L, %L, %L, %L, 1)',
         :'p_alice', tests.uid('alice'), :'a_raw', 'image'),
  'service_role : rattachement sans registre possible'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Fichier inscrit : non remplaçable, quel que soit le chemin
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.throws(
  format($q$insert into storage.objects (bucket_id, name, version) values ('post-media', %L, 'v2')
            on conflict (bucket_id, name) do update set version = excluded.version$q$, :'a_ok'),
  'invalid_media', 'upsert d''un fichier vérifié refusé'
);
select tests.affects(
  format('delete from storage.objects where name = %L', :'a_ok'),
  1, 'le propriétaire peut supprimer son fichier vérifié'
);
select tests.throws(
  format($q$insert into storage.objects (bucket_id, name) values ('post-media', %L)$q$, :'a_ok'),
  'invalid_media', 'renvoi d''un autre contenu sous le nom d''un fichier vérifié refusé'
);
select tests.verify_media('post-media', :'a_del');
select tests.affects(format('delete from storage.objects where name = %L', :'a_del'), 1, 'suppression d''un fichier vérifié non rattaché');
select tests.throws(
  format('insert into public.post_media (post_id, path, kind, position) values (%L, %L, %L, 2)', :'p_alice', :'a_del', 'image'),
  'invalid_media', 'un fichier vérifié puis supprimé ne peut plus être rattaché'
);
select tests.logout();

-- Envoi par URL signée (le serveur Storage écrit sans politique, comme le service_role).
select tests.login_service();
select tests.throws(
  format($q$insert into storage.objects (bucket_id, name) values ('post-media', %L)$q$, :'a_ok'),
  'invalid_media', 'URL signée : recréation sous un nom vérifié refusée'
);
select tests.throws(
  format($q$update storage.objects set version = 'remplace' where bucket_id = 'message-media' and name = %L$q$, :'a_msg'),
  'invalid_media', 'URL signée (upsert) : nouveau contenu d''un fichier vérifié refusé'
);
select tests.throws(
  format($q$update storage.objects set name = %L where bucket_id = 'message-media' and name = %L$q$,
         tests.uid('alice') || '/' || gen_random_uuid() || '.png', :'a_msg'),
  'invalid_media', 'déplacement d''un fichier vérifié refusé'
);
select tests.affects(
  format($q$update storage.objects set version = 'v2' where bucket_id = 'post-media' and name = %L$q$, :'a_raw'),
  1, 'un fichier non inscrit reste modifiable par le serveur'
);
select tests.affects(
  format($q$update storage.objects set last_accessed_at = now() where bucket_id = 'message-media' and name = %L$q$, :'a_msg'),
  1, 'mise à jour technique (sans changer le contenu) d''un fichier vérifié possible'
);
select tests.logout();

-- Empreinte : un fichier remplacé PENDANT la vérification n'est pas inscrit.
insert into storage.objects (bucket_id, name, version) values ('post-media', :'a_swap', 'v1');
select tests.login_service();
select b.object_id as sw_id, b.object_version as sw_version
from public.begin_media_verification(tests.uid('alice'), 'post-media', array[:'a_swap']) b \gset
select tests.is(:'sw_version'::text, 'v1'::text, 'begin_media_verification renvoie l''empreinte du fichier');
select tests.logout();
delete from storage.objects where name = :'a_swap';
insert into storage.objects (bucket_id, name, version) values ('post-media', :'a_swap', 'v1');
select tests.login_service();
select tests.throws(
  format($q$select public.register_verified_media(%L, 'post-media', %L::jsonb)$q$, tests.uid('alice'),
         jsonb_build_array(jsonb_build_object('name', :'a_swap', 'kind', 'image', 'mime', 'image/jpeg',
                                              'object_id', :'sw_id', 'object_version', :'sw_version'))),
  'invalid_media', 'fichier remplacé pendant la vérification : inscription refusée'
);
select tests.throws(
  format($q$select public.register_verified_media(%L, 'post-media', %L::jsonb)$q$, tests.uid('bob'),
         jsonb_build_array(jsonb_build_object('name', :'a_swap', 'kind', 'image', 'mime', 'image/jpeg',
                                              'object_id', (select id from storage.objects where name = :'a_swap'), 'object_version', 'v1'))),
  'invalid_media', 'inscription au nom d''un autre membre que le dossier refusée'
);
select tests.throws(
  format($q$select public.register_verified_media(%L, 'post-media', %L::jsonb)$q$, tests.uid('alice'),
         jsonb_build_array(jsonb_build_object('name', :'a_swap', 'kind', 'image', 'mime', 'text/html',
                                              'object_id', (select id from storage.objects where name = :'a_swap'), 'object_version', 'v1'))),
  'invalid_media', 'inscription d''un type non accepté par le bucket refusée'
);
select tests.throws(
  format($q$select public.begin_media_verification(%L, 'post-media', array[%L])$q$, tests.uid('alice'), tests.uid('bob') || '/' || gen_random_uuid() || '.jpg'),
  'invalid_media', 'begin_media_verification : chemin hors du dossier du membre refusé'
);
select tests.throws(
  format($q$select public.begin_media_verification(%L, 'post-media', array[%L, %L, %L, %L, %L])$q$, tests.uid('alice'),
         :'a_swap', :'a_swap', :'a_swap', :'a_swap', :'a_swap'),
  'invalid_media', 'begin_media_verification : 4 fichiers au plus'
);
select tests.throws(
  format($q$select public.begin_media_verification(%L, 'moderation-evidence', array[%L])$q$, tests.uid('alice'), :'a_swap'),
  'invalid_media', 'begin_media_verification : bucket hors liste refusé'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- RPC réservées au serveur, registre illisible
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.throws(
  format($q$select public.begin_media_verification(%L, 'post-media', array[%L])$q$, tests.uid('alice'), :'a_swap'),
  '%permission denied%', 'un membre ne peut pas appeler begin_media_verification'
);
select tests.throws(
  format($q$select public.register_verified_media(%L, 'post-media', '[]'::jsonb)$q$, tests.uid('alice')),
  '%permission denied%', 'un membre ne peut pas s''inscrire lui-même au registre'
);
select tests.throws('select public.purge_verified_media()', '%permission denied%', 'un membre ne peut pas lancer la purge');
select tests.throws('select 1 from private.verified_media', '%permission denied%', 'un membre ne lit pas le registre');
select tests.logout();
select tests.login_anon();
select tests.throws('select public.purge_verified_media()', '%permission denied%', 'anon ne peut pas lancer la purge');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Limite : 120 fichiers vérifiés par heure et par membre
-- -----------------------------------------------------------------------------
select tests.reset_rate_limits();
select tests.login_service();
select tests.lives(
  format($q$do $d$
    begin
      for i in 1 .. 30 loop
        perform public.begin_media_verification(%1$L::uuid, 'post-media', array[
          %1$L || '/' || gen_random_uuid() || '.jpg', %1$L || '/' || gen_random_uuid() || '.jpg',
          %1$L || '/' || gen_random_uuid() || '.jpg', %1$L || '/' || gen_random_uuid() || '.jpg']);
      end loop;
    end
  $d$$q$, tests.uid('alice')),
  '120 vérifications en une heure acceptées (30 × 4)'
);
select tests.throws(
  format($q$select public.begin_media_verification(%L, 'post-media', array[%L])$q$, tests.uid('alice'), :'a_swap'),
  'rate_limited', 'la 121e vérification de l''heure est refusée (rate_limited)'
);
select tests.lives(
  format($q$select public.begin_media_verification(%L, 'avatars', array[%L])$q$, tests.uid('bob'), :'b_avatar'),
  'la limite est propre à chaque membre'
);
select tests.logout();
update private.rate_limit_events set created_at = now() - interval '61 minutes' where action = 'media_verify';
select tests.login_service();
select tests.lives(
  format($q$select public.begin_media_verification(%L, 'post-media', array[%L])$q$, tests.uid('alice'), :'a_swap'),
  'une heure plus tard, la vérification est de nouveau possible'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Purge quotidienne
-- -----------------------------------------------------------------------------
-- État : a_ok (rattaché, fichier supprimé), a_msg (rattaché), a_avatar (rattaché deux fois),
-- b_avatar (non rattaché, récent), a_other_bucket (non rattaché, récent),
-- a_fake_kind (non rattaché, récent), a_del (non rattaché, fichier supprimé).
update private.verified_media set verified_at = now() - interval '2 days' where name in (:'a_ok', :'a_msg', :'a_other_bucket');
delete from storage.objects where bucket_id = 'post-media' and name = :'a_fake_kind';
select tests.login_service();
select tests.is(public.purge_verified_media(), 3, 'purge : entrées non rattachées anciennes ou sans fichier');
select tests.logout();
select tests.rows(format('select 1 from private.verified_media where name = %L', :'a_other_bucket'), 0, 'purge : non rattaché depuis plus de 24 h');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'a_fake_kind'), 0, 'purge : fichier disparu et non rattaché');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'a_del'), 0, 'purge : fichier supprimé par son propriétaire et non rattaché');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'b_avatar'), 1, 'purge : non rattaché mais récent, gardé');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'a_msg'), 1, 'purge : rattaché à un message, gardé');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'a_ok'), 1, 'purge : rattaché (fichier supprimé), gardé : le nom reste bloqué');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'a_avatar'), 1, 'purge : avatar rattaché, gardé');

-- =============================================================================
-- Filtre de contenu
-- =============================================================================
select tests.is(private.normalize_filter_text('Ça, c''est NÈGRE !!!'), 'ca c est negre', 'normalisation : minuscules, accents, ponctuation');
select tests.is(private.normalize_filter_text('S4L3 n3gr3'), 'sale negre', 'normalisation : chiffres-leurres');
select tests.is(private.normalize_filter_text('n.e.g.r.e'), 'negre', 'normalisation : lettres séparées recollées');
select tests.is(private.normalize_filter_text('saaaaaale'), 'saaale', 'normalisation : répétitions limitées à 3');
select tests.is(private.normalize_filter_text('Œuvre @ $ainte'), 'oeuvre a sainte', 'normalisation : ligatures, @ et $');
select tests.is(private.normalize_filter_text(null), '', 'normalisation : texte absent');
select tests.is(
  private.filter_term_pattern('sale pd', false),
  '(?:^| )(?:s|sss+)(?:a|aaa+)(?:l|lll+)(?:e|eee+) ?(?:p|ppp+)(?:d|ddd+)(?: |$)',
  'motif : mot entier, répétitions, espace facultatif'
);
select tests.ok(
  (select is_prefix and normalized = 'youpin' from public.moderation_terms where term = 'youpin*'),
  'terme suivi de « * » : préfixe'
);

-- Refus pour un membre, sur chaque type de texte.
select tests.login('alice');
select tests.throws($q$insert into public.posts (body, category) values ('Franchement, sale nègre.', 'discut')$q$,
  'content_filtered', 'post : terme refusé');
select tests.throws($q$insert into public.posts (body, category) values ('S4LE N3GRE', 'discut')$q$,
  'content_filtered', 'post : leetspeak et majuscules');
select tests.throws($q$insert into public.posts (body, category) values ('s.a.l.e n.e.g.r.e', 'discut')$q$,
  'content_filtered', 'post : lettres séparées');
select tests.throws($q$insert into public.posts (body, category) values ('saaaale   négre', 'discut')$q$,
  'content_filtered', 'post : répétitions et espaces');
select tests.throws($q$insert into public.posts (body, category) values ('Ces BOUGNOULES', 'discut')$q$,
  'content_filtered', 'post : terme préfixe (pluriel)');
select tests.throws($q$insert into public.posts (body, category) values ('Je vais t''égorger.', 'discut')$q$,
  'content_filtered', 'post : menace explicite (élision)');
select tests.throws(format('insert into public.comments (post_id, body) values (%L, %L)', :'p_alice', 'mort aux juifs'),
  'content_filtered', 'commentaire : terme refusé');
select tests.throws(format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'Heil Hitler'),
  'content_filtered', 'message : terme refusé');
select tests.throws(
  $q$insert into public.job_offers (contract, title, company, city, description) values ('cdd', 'Offre', 'Entreprise', 'Lyon', 'Pas de sales arabes')$q$,
  'content_filtered', 'offre : description refusée');
select tests.throws(
  $q$insert into public.job_offers (contract, title, company, city, description, url) values ('cdd', 'Offre', 'Entreprise', 'Lyon', 'Bien', 'https://exemple.fr/sale-juif')$q$,
  'content_filtered', 'offre : lien refusé');
select tests.throws($q$update public.profiles set username = 'sale_pd' where id = auth.uid()$q$,
  'content_filtered', 'profil : pseudo refusé');
select tests.throws($q$update public.profiles set display_name = 'Youpine' where id = auth.uid()$q$,
  'content_filtered', 'profil : nom affiché refusé');
select tests.throws($q$update public.profiles set bio = 'je vais te violer' where id = auth.uid()$q$,
  'content_filtered', 'profil : bio refusée');
select tests.throws($q$select public.create_community('groupe-propre', 'Mort aux arabes')$q$,
  'content_filtered', 'groupe : nom refusé');
select tests.throws(format('update public.communities set description = %L where id = %L', 'Sieg heil', :'commu'),
  'content_filtered', 'groupe : description refusée');
select tests.throws(
  format('select public.create_group_chat(%L, array[%L, %L]::uuid[])', 'sale juive', tests.uid('carol'), tests.uid('dave')),
  'content_filtered', 'conversation de groupe : titre refusé');

-- Faux positifs évités (mot entier, lettre doublée, mot seul).
select tests.logout();
select tests.reset_rate_limits();
select tests.login('alice');
select tests.lives($q$insert into public.posts (body, category) values ('Réunion dans la salle arabe du musée', 'discut')$q$,
  'pas de faux positif : « salle » n''est pas « sale »');
select tests.lives($q$insert into public.posts (body, category) values ('Je parle arabe et je cherche une parabole', 'discut')$q$,
  'pas de faux positif : mot seul et mot contenant un terme');
select tests.lives($q$insert into public.posts (body, category) values ('Youpi ! Envoie le pdf, sale temps', 'discut')$q$,
  'pas de faux positif : « youpi », « pdf »');
select tests.lives($q$insert into public.posts (body, category) values ('Mort aux rats, et vive le travail', 'discut')$q$,
  'pas de faux positif : expression proche');
select tests.lives(format('update public.posts set visibility = %L where id = %L', 'friends', :'p_alice'),
  'changer un autre champ ne relance pas le filtre');
select tests.logout();

-- Le serveur n'est pas filtré.
select tests.login_service();
select tests.lives(
  format($q$insert into public.posts (author_id, body, category) values (%L, 'sale nègre (citation conservée par l''équipe)', 'discut')$q$, tests.uid('alice')),
  'service_role : pas de filtre'
);
select tests.logout();

-- Un texte existant non modifié ne bloque pas les autres mises à jour du membre.
update public.profiles set bio = 'sale pd' where id = tests.uid('alice');
select tests.login('alice');
select tests.affects($q$update public.profiles set city = 'Paris' where id = auth.uid()$q$, 1,
  'texte non modifié : pas de nouveau contrôle');
select tests.logout();

-- La liste n'est ni lisible ni modifiable par les membres.
select tests.login('alice');
select tests.throws('select 1 from public.moderation_terms', '%permission denied%', 'un membre ne lit pas la liste des termes');
select tests.throws($q$insert into public.moderation_terms (term) values ('bonjour')$q$, '%permission denied%', 'un membre ne modifie pas la liste');
select tests.throws($q$select private.contains_filtered_term('test')$q$, '%permission denied%', 'un membre ne teste pas la liste');
select tests.logout();
select tests.login_anon();
select tests.throws('select 1 from public.moderation_terms', '%permission denied%', 'anon ne lit pas la liste des termes');
select tests.logout();

-- La modération complète la liste (service_role).
select tests.login_service();
select tests.lives($q$insert into public.moderation_terms (term, note) values ('Zorglüb', 'test')$q$, 'service_role : ajout d''un terme');
select tests.lives($q$insert into public.moderation_terms (term, note) values ('Krakou*', 'test')$q$, 'service_role : ajout d''un préfixe');
select tests.throws($q$insert into public.moderation_terms (term) values ('ZORGLUB')$q$, '%moderation_terms_normalized_key%', 'terme en double refusé');
select tests.throws($q$insert into public.moderation_terms (term) values ('!!')$q$, '%moderation_terms_normalized_length%', 'terme vide après normalisation refusé');
select tests.logout();
select tests.reset_rate_limits();
select tests.login('alice');
select tests.throws($q$insert into public.posts (body, category) values ('Quel zorglub', 'discut')$q$,
  'content_filtered', 'nouveau terme appliqué tout de suite');
select tests.lives($q$insert into public.posts (body, category) values ('Les zorglubs', 'discut')$q$,
  'terme sans « * » : mot entier seulement');
select tests.throws($q$insert into public.posts (body, category) values ('Les krakouilles', 'discut')$q$,
  'content_filtered', 'préfixe : toutes les formes');
select tests.logout();

-- Compte supprimé : ses entrées du registre partent avec lui.
delete from auth.users where id = tests.uid('bob');
select tests.rows(format('select 1 from private.verified_media where name = %L', :'b_avatar'), 0, 'compte supprimé : ses entrées partent avec lui');

rollback;
