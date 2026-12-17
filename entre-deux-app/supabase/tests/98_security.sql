-- =============================================================================
-- Scénario 98 : durcissements de l'audit de sécurité
--   - fichiers figés comme preuves de modération : non supprimables par leur propriétaire ;
--   - avatars : on ne liste que son propre dossier ;
--   - profils : date de suspension, CGU et attestation d'âge lisibles par soi seulement ;
--   - avatar d'une communauté : fichier vérifié (registre), envoyé par la personne qui le pose ;
--   - formulaire public /signaler : usage unique du formulaire, limites par e-mail et par
--     empreinte de connexion, empreinte jamais conservée avec la notice.
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');

select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as evid_img \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as free_img \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.webp' as alice_avatar \gset
select tests.uid('bob') || '/' || gen_random_uuid() || '.webp' as bob_avatar \gset

-- -----------------------------------------------------------------------------
-- Preuves de modération
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into storage.objects (bucket_id, name) values ('post-media', :'evid_img'), ('post-media', :'free_img');
select tests.verify_media('post-media', :'evid_img');
insert into public.posts (body, category) values ('Post signalé avec photo', 'tip') returning id as p_alice \gset
insert into public.post_media (post_id, path, kind) values (:'p_alice', :'evid_img', 'image');
select tests.logout();

select tests.login('bob');
insert into storage.objects (bucket_id, name) values ('avatars', :'bob_avatar');
select tests.verify_media('avatars', :'bob_avatar');
insert into public.reports (target_type, target_id, reason) values ('post', :'p_alice', 'haine');
select tests.is(
  public.is_own_media_evidence(:'evid_img'), null::boolean,
  'is_own_media_evidence : rien n''est révélé sur le fichier de quelqu''un d''autre'
);
select tests.logout();

select tests.login('alice');
select tests.is(public.is_own_media_evidence(:'evid_img'), true, 'le média du post signalé est une preuve');
select tests.is(public.is_own_media_evidence(:'free_img'), false, 'un média jamais signalé n''est pas une preuve');
select tests.affects(format('delete from public.posts where id = %L', :'p_alice'), 1, 'l''autrice supprime son post signalé');
select tests.affects(
  format('delete from storage.objects where name = %L', :'evid_img'),
  0, 'le fichier figé comme preuve n''est pas supprimable par son propriétaire'
);
select tests.affects(
  format('delete from storage.objects where name = %L', :'free_img'),
  1, 'un fichier qui n''est pas une preuve reste supprimable'
);
select tests.logout();

select tests.login_anon();
select tests.throws(
  format('select public.is_own_media_evidence(%L)', :'evid_img'),
  '%permission denied%', 'anon ne peut pas appeler is_own_media_evidence'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Avatars : lecture par l'URL publique, liste limitée à son dossier
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into storage.objects (bucket_id, name) values ('avatars', :'alice_avatar');
select tests.verify_media('avatars', :'alice_avatar');
select tests.rows(format('select 1 from storage.objects where name = %L', :'alice_avatar'), 1, 'avatars : on voit son propre fichier');
select tests.rows(format('select 1 from storage.objects where name = %L', :'bob_avatar'), 0, 'avatars : on ne liste pas le dossier d''un autre');

-- -----------------------------------------------------------------------------
-- Avatar d'une communauté
-- -----------------------------------------------------------------------------
select public.create_community('groupe-secu', 'Groupe sécu') as commu \gset
select tests.throws(
  format('update public.communities set avatar_path = %L where id = %L', :'bob_avatar', :'commu'),
  '%invalid_media%', 'avatar de groupe : la photo d''un autre membre est refusée'
);
select tests.throws(
  format('update public.communities set avatar_path = %L where id = %L', tests.uid('alice') || '/' || gen_random_uuid() || '.webp', :'commu'),
  '%invalid_media%', 'avatar de groupe : un fichier inexistant est refusé'
);
select tests.lives(
  format('update public.communities set avatar_path = %L where id = %L', :'alice_avatar', :'commu'),
  'avatar de groupe : son propre fichier envoyé est accepté'
);
select tests.lives(
  format($q$update public.communities set description = 'Mise à jour' where id = %L$q$, :'commu'),
  'mise à jour du groupe sans changer d''avatar'
);
select tests.logout();

select tests.lives(
  format('update public.communities set avatar_path = %L where id = %L', :'bob_avatar', :'commu'),
  'avatar de groupe : le serveur (sans session de membre) n''est pas limité'
);

-- -----------------------------------------------------------------------------
-- Profils : colonnes de conformité et de modération réservées au membre lui-même
-- -----------------------------------------------------------------------------
update public.profiles set suspended_until = now() + interval '3 days' where id = tests.uid('bob');
select tests.login('alice');
select tests.throws(
  format('select suspended_until from public.profiles where id = %L', tests.uid('bob')),
  '%permission denied%', 'la date de suspension d''un autre membre n''est pas lisible'
);
select tests.throws(
  format('select terms_accepted_at, age_attested_at from public.profiles where id = %L', tests.uid('bob')),
  '%permission denied%', 'les dates d''acceptation des CGU et d''attestation d''âge d''un autre membre ne sont pas lisibles'
);
select tests.throws('select * from public.profiles', '%permission denied%', 'select * sur profiles refusé (colonnes réservées)');
select tests.rows(
  format('select username, display_name, avatar_path, bio, city, status, onboarded_at from public.profiles where id = %L', tests.uid('bob')),
  1, 'les colonnes publiques d''un autre profil restent lisibles'
);
select tests.rows('select 1 from public.my_profile()', 1, 'my_profile() : une seule ligne');
select tests.is((select id from public.my_profile()), tests.uid('alice'), 'my_profile() renvoie son propre profil');
select tests.logout();
select tests.login('bob');
select tests.ok((select suspended_until > now() from public.my_profile()), 'le membre suspendu voit sa propre suspension');
select tests.logout();
select tests.login_anon();
select tests.throws('select * from public.my_profile()', '%permission denied%', 'anon ne peut pas appeler my_profile()');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Formulaire public /signaler
-- -----------------------------------------------------------------------------
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith, form_nonce)
     values ('A', 'a@example.test', 'https://x/post/1', 'haine', 'Explication', true, 'pas un nonce !')$q$,
  '%public_notices_form_nonce_format%', 'nonce de formulaire au format libre refusé'
);
insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith, form_nonce)
values ('A', 'a@example.test', 'https://x/post/1', 'haine', 'Explication', true, 'nonce-unique-000000000001');
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith, form_nonce)
     values ('A', 'b@example.test', 'https://x/post/1', 'haine', 'Explication', true, 'nonce-unique-000000000001')$q$,
  '%public_notices_form_nonce_key%', 'un même formulaire ne peut être envoyé qu''une fois'
);

-- 3 notices par adresse e-mail (casse ignorée) et par 24 h.
insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
values ('M', 'Meme@Example.test', 'https://x/post/1', 'haine', 'Explication', true),
       ('M', 'meme@example.test', 'https://x/post/2', 'haine', 'Explication', true),
       ('M', 'MEME@example.test', 'https://x/post/3', 'haine', 'Explication', true);
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
     values ('M', 'meme@example.test', 'https://x/post/4', 'haine', 'Explication', true)$q$,
  '%rate_limited%', '4e notice avec la même adresse e-mail en 24 h refusée'
);

-- 5 notices par empreinte de connexion et par 24 h ; l'empreinte n'est jamais conservée.
insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith, requester_hash)
select 'H', 'h' || i || '@example.test', 'https://x/post/' || i, 'haine', 'Explication', true, 'empreinte-de-test-0001'
from generate_series(1, 5) as i;
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith, requester_hash)
     values ('H', 'h6@example.test', 'https://x/post/6', 'haine', 'Explication', true, 'empreinte-de-test-0001')$q$,
  '%rate_limited%', '6e notice depuis la même connexion en 24 h refusée'
);
select tests.lives(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith, requester_hash)
     values ('H', 'h7@example.test', 'https://x/post/7', 'haine', 'Explication', true, 'empreinte-de-test-0002')$q$,
  'une autre connexion n''est pas concernée'
);
select tests.rows('select 1 from public.public_notices where requester_hash is not null', 0, 'l''empreinte n''est jamais enregistrée avec la notice');
select tests.rows('select 1 from private.notice_rate_events', 6, 'les empreintes sont dans le journal privé');

-- Purge quotidienne : réservée au serveur.
select tests.login('alice');
select tests.throws('select public.purge_notice_rate_events()', '%permission denied%', 'un membre ne peut pas purger le journal');
select tests.logout();
update private.notice_rate_events set created_at = now() - interval '25 hours';
select tests.login_service();
select tests.is(public.purge_notice_rate_events(), 6, 'purge : empreintes de plus de 24 h effacées');
select tests.logout();
select tests.rows('select 1 from private.notice_rate_events', 0, 'journal vide après la purge');

rollback;
