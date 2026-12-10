-- =============================================================================
-- Scénario 85 : modération et conformité (DSA / RGPD)
--   alice : autrice signalée ; bob : signaleur (ami d'alice) ; carol : membre tiers ;
--   mod : modérateur ; mod2 : modérateur qui sera suspendu
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('mod');
select tests.create_user('mod2');
select tests.create_user('dave');
select tests.make_moderator('mod');
select tests.make_moderator('mod2');

insert into public.friendships (requester_id, addressee_id, status, responded_at)
values (tests.uid('alice'), tests.uid('bob'), 'accepted', now());

select tests.login('bob');
insert into public.posts (body, category) values ('Post public de bob', 'tip') returning id as p_bob \gset
select public.create_community('commu-de-bob', 'Commu de bob') as commu_bob \gset
select tests.logout();

select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as alice_img \gset
select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as alice_img2 \gset
-- Vérifié par le serveur (registre des médias, migration 8).
select tests.verify_media('post-media', :'alice_img');

select tests.login('alice');
insert into public.posts (body, category, visibility) values ('Texte original litigieux', 'discut', 'friends')
  returning id as p_alice \gset
insert into public.post_media (post_id, path, kind) values (:'p_alice', :'alice_img', 'image');
insert into public.posts (body, category) values ('Post public d''alice', 'tip') returning id as p_alice_pub \gset
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
insert into public.messages (conversation_id, body) values (:'dm', 'Message privé limite') returning id as m_alice \gset
select tests.logout();

-- -----------------------------------------------------------------------------
-- Signalement : copie figée, non falsifiable, uniquement sur un contenu visible
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason, content_snapshot) values ('post', %L, 'haine', '{"body":"faux"}')$q$, :'p_alice'),
  '%permission denied%', 'le client ne peut pas fournir la copie du contenu (content_snapshot)'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason, target_user_id) values ('post', %L, 'haine', %L)$q$,
         :'p_alice', tests.uid('carol')),
  '%permission denied%', 'le client ne peut pas désigner la personne visée (target_user_id)'
);
insert into public.reports (target_type, target_id, reason, details)
values ('post', :'p_alice', 'haine', 'Propos haineux')
returning id as r_post \gset
insert into public.reports (target_type, target_id, reason)
values ('message', :'m_alice', 'harcelement')
returning id as r_msg \gset
select tests.is(
  (select content_snapshot ->> 'body' from public.reports where id = :'r_post'), 'Texte original litigieux',
  'la copie contient le texte du post au moment du signalement'
);
select tests.is(
  (select content_snapshot -> 'media' -> 0 ->> 'path' from public.reports where id = :'r_post'), :'alice_img',
  'la copie contient les chemins des médias'
);
select tests.is(
  (select target_user_id from public.reports where id = :'r_post'), tests.uid('alice'),
  'la personne visée est déduite par le serveur'
);
select tests.is(
  (select content_snapshot ->> 'body' from public.reports where id = :'r_msg'), 'Message privé limite',
  'un membre de la conversation peut signaler un message (copie du message)'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('post', %L, 'spam')$q$, gen_random_uuid()),
  'not_found', 'signaler un contenu inexistant : not_found'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('profile', %L, 'spam')$q$, tests.uid('bob')),
  'invalid_target', 'impossible de se signaler soi-même'
);
select tests.logout();

-- La copie reste figée si l'autrice modifie son post ensuite.
select tests.login('alice');
update public.posts set body = 'Texte adouci après coup' where id = :'p_alice';
select tests.is((select count(*) from public.reports), 0::bigint, 'la personne signalée ne voit pas les signalements');
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('post', %L, 'spam')$q$, :'p_alice'),
  'invalid_target', 'impossible de signaler son propre contenu'
);
select tests.logout();
select tests.login('bob');
select tests.is(
  (select content_snapshot ->> 'body' from public.reports where id = :'r_post'), 'Texte original litigieux',
  'copie figée : la modification ultérieure du post ne change pas la preuve'
);
select tests.logout();

-- Même le service_role ne peut pas réécrire la preuve.
select tests.login_service();
update public.reports set content_snapshot = '{"body":"falsifié"}', target_id = gen_random_uuid() where id = :'r_post';
insert into public.reports (reporter_id, target_type, target_id, reason, content_snapshot)
values (tests.uid('dave'), 'post', :'p_bob', 'spam', '{"body":"faux"}')
returning id as r_svc, content_snapshot ->> 'body' as svc_snapshot_body \gset
select tests.logout();
select tests.is(:'svc_snapshot_body'::text, 'Post public de bob', 'service_role : la copie est elle aussi faite par le serveur');
delete from public.reports where id = :'r_svc';
select tests.ok(
  (select content_snapshot ->> 'body' = 'Texte original litigieux' and target_id = :'p_alice'::uuid
   from public.reports where id = :'r_post'),
  'copie et cible immuables, même pour le service_role'
);

-- carol (non amie, hors conversation) ne peut pas exfiltrer du contenu via un signalement.
select tests.login('carol');
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('post', %L, 'spam')$q$, :'p_alice'),
  'not_found', 'impossible de signaler (et donc copier) un post « friends » invisible'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('message', %L, 'spam')$q$, :'m_alice'),
  'not_found', 'impossible de signaler un message d''une conversation dont on n''est pas membre'
);
insert into public.reports (target_type, target_id, reason) values ('post', :'p_alice_pub', 'spam') returning id as r_carol \gset
select tests.is((select count(*) from public.reports), 1::bigint, 'carol ne lit que son propre signalement');
select tests.rows(
  format('select 1 from public.reports where id in (%L, %L)', :'r_post', :'r_msg'),
  0, 'un signaleur ne lit pas les signalements des autres'
);
select tests.rows('select 1 from public.moderators', 0, 'un membre ne voit pas la liste des modérateurs');
select tests.is(public.is_moderator(), false, 'is_moderator() = faux pour un membre');
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('post', %L, 'content_removed', 'spam', 'terms', 'Règles de la communauté', 'Je me fais justice')$q$, :'p_alice_pub'),
  '%row-level security%', 'un membre ne peut pas prendre de décision de modération'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Modérateurs : lecture de tout, décisions tracées (insérer = appliquer)
-- -----------------------------------------------------------------------------
select tests.login('mod');
select tests.is(public.is_moderator(), true, 'is_moderator() = vrai pour un modérateur');
select tests.is((select count(*) from public.reports), 3::bigint, 'un modérateur lit tous les signalements');
select tests.is(
  (select content_snapshot ->> 'body' from public.reports where id = :'r_msg'), 'Message privé limite',
  'le modérateur lit la copie du message sans accès à la conversation'
);
select tests.rows(
  format('select 1 from public.messages where id = %L', :'m_alice'),
  0, 'le modérateur n''a pas accès aux conversations privées'
);
select tests.throws(
  'select resolved_by from public.reports',
  '%permission denied%', 'resolved_by illisible même pour un modérateur (service_role uniquement)'
);
select tests.throws(
  format('insert into public.moderators (user_id) values (%L)', tests.uid('carol')),
  '%permission denied%', 'un modérateur ne peut pas nommer d''autres modérateurs'
);
select tests.affects(
  format('delete from public.posts where id = %L', :'p_alice_pub'),
  0, 'aucune suppression directe de contenu par un modérateur (passer par moderation_actions)'
);
select tests.throws(
  format($q$insert into public.moderation_actions (moderator_id, target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values (%L, 'post', %L, 'warning', 'spam', 'terms', 'Règles de la communauté', 'Usurpation')$q$, tests.uid('mod2'), :'p_alice'),
  '%row-level security%', 'impossible d''agir au nom d''un autre modérateur'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('post', %L, 'content_removed', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', '   ')$q$, :'p_alice'),
  '%moderation_actions_statement_length%', 'un exposé des motifs est obligatoire'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('post', %L, 'content_removed', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'x')$q$, gen_random_uuid()),
  'not_found', 'retrait d''un contenu inexistant : not_found'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, report_id, action, reason_category, ground_type, ground_reference, statement)
           values ('post', %L, %L, 'content_removed', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'x')$q$, :'p_alice', :'r_msg'),
  'invalid_report', 'le signalement lié doit viser le même contenu'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement, content_snapshot)
           values ('post', %L, 'warning', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'x', '{}')$q$, :'p_alice'),
  '%permission denied%', 'la copie du contenu d''une décision est faite par le serveur'
);
-- Retrait du post signalé.
insert into public.moderation_actions (target_type, target_id, report_id, action, reason_category, ground_type, ground_reference, statement)
values ('post', :'p_alice', :'r_post', 'content_removed', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24',
        'Ton post a été retiré : il contient des propos haineux (règles de la communauté, art. 3).')
returning id as a_remove \gset
select tests.is(
  (select status::text from public.reports where id = :'r_post'), 'actioned',
  'le signalement lié passe en « actioned »'
);
select tests.ok((select resolved_at is not null from public.reports where id = :'r_post'), 'resolved_at renseigné');
select tests.throws(
  format($q$update public.moderation_actions set statement = 'réécrit' where id = %L$q$, :'a_remove'),
  '%permission denied%', 'une décision ne peut pas être modifiée'
);
select tests.throws(
  format('delete from public.moderation_actions where id = %L', :'a_remove'),
  '%permission denied%', 'une décision ne peut pas être supprimée'
);
-- Classement sans suite du signalement du message.
insert into public.moderation_actions (target_type, target_id, report_id, action, reason_category, ground_type, ground_reference, statement)
values ('message', :'m_alice', :'r_msg', 'report_dismissed', 'harcelement', 'terms', 'Règles de la communauté',
        'Après examen, ce message ne contrevient pas à nos règles.');
select tests.is(
  (select status::text || ' | ' || resolution_note from public.reports where id = :'r_msg'),
  'dismissed | Après examen, ce message ne contrevient pas à nos règles.',
  'report_dismissed : signalement classé, motif communiqué au signaleur'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('message', %L, 'report_dismissed', 'harcelement', 'terms', 'Règles de la communauté', 'x')$q$, :'m_alice'),
  'not_found', 'report_dismissed sans signalement ouvert : not_found'
);
select tests.logout();

-- Vérifications en superutilisateur (vue « service_role »).
select tests.ok(not exists (select 1 from public.posts where id = :'p_alice'), 'content_removed : le post est supprimé');
select tests.ok(not exists (select 1 from public.post_media where post_id = :'p_alice'), 'content_removed : ses médias aussi');
select tests.ok(exists (select 1 from public.messages where id = :'m_alice'), 'report_dismissed : le message reste en place');
select tests.ok(
  (select moderator_id = tests.uid('mod') and resolved_by = tests.uid('mod')
   from public.moderation_actions a join public.reports r on r.id = a.report_id where a.id = :'a_remove'),
  'le journal enregistre le modérateur (lisible via service_role)'
);
select tests.login_service();
select tests.throws(
  format($q$update public.moderation_actions set statement = 'réécrit' where id = %L$q$, :'a_remove'),
  'forbidden', 'journal en ajout seul, même pour le service_role'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('profile', %L, 'warning', 'spam', 'terms', 'Règles de la communauté', 'x')$q$, tests.uid('alice')),
  'invalid_moderator', 'service_role : le modérateur doit être nommé'
);
select tests.throws(
  format($q$insert into public.moderation_actions (moderator_id, target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values (%L, 'profile', %L, 'warning', 'spam', 'terms', 'Règles de la communauté', 'x')$q$, tests.uid('carol'), tests.uid('dave')),
  'invalid_moderator', 'service_role : la personne nommée doit être modératrice'
);
select tests.lives(
  format($q$insert into public.moderation_actions (moderator_id, target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values (%L, 'profile', %L, 'warning', 'spam', 'terms', 'Règles de la communauté', 'Avertissement envoyé côté serveur.')$q$, tests.uid('mod'), tests.uid('dave')),
  'service_role : décision au nom d''un modérateur réel'
);
select tests.logout();

-- Ce que voient les personnes concernées.
select tests.login('alice');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'moderation' and entity_id = %L and actor_id is null$q$, :'a_remove'),
  1, 'l''autrice reçoit une notification « moderation » (sans révéler le modérateur)'
);
select tests.rows(
  $q$select 1 from public.notifications where type = 'moderation'$q$,
  1, 'pas de notification à l''autrice pour un signalement classé sans suite'
);
select tests.rows(
  $q$select 1 from public.moderation_actions where action = 'report_dismissed'$q$,
  0, 'la personne visée ne voit pas les classements sans suite (protection du signaleur)'
);
select tests.is(
  (select statement from public.moderation_actions where id = :'a_remove'),
  'Ton post a été retiré : il contient des propos haineux (règles de la communauté, art. 3).',
  'la personne concernée lit l''exposé des motifs'
);
select tests.is(
  (select report_id from public.moderation_actions where id = :'a_remove'), :'r_post'::uuid,
  'la décision indique qu''elle fait suite à un signalement'
);
select tests.is(
  (select content_snapshot ->> 'body' from public.moderation_actions where id = :'a_remove'), 'Texte adouci après coup',
  'la décision garde une copie du contenu retiré'
);
select tests.throws(
  'select moderator_id from public.moderation_actions',
  '%permission denied%', 'la personne sanctionnée ne peut pas connaître le modérateur'
);
select tests.throws('select * from public.moderation_actions', '%permission denied%', 'select * impossible sur moderation_actions (colonnes à lister)');
select tests.logout();

select tests.login('bob');
select tests.rows(
  $q$select 1 from public.notifications where type = 'report_resolved'$q$,
  2, 'le signaleur est notifié de chaque décision sur ses signalements'
);
select tests.rows(
  format($q$select 1 from public.reports where id = %L and status = 'actioned'$q$, :'r_post'),
  1, 'le signaleur lit la décision sur son signalement'
);
select tests.rows('select 1 from public.moderation_actions', 0, 'un tiers ne lit pas les décisions visant quelqu''un d''autre');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Fondement (art. 17 DSA), gel et transmission aux autorités (art. 18 DSA)
-- -----------------------------------------------------------------------------
select tests.login('mod');
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, statement)
           values ('profile', %L, 'warning', 'spam', 'x')$q$, tests.uid('alice')),
  '%null value in column "ground_type"%', 'fondement obligatoire (ground_type)'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('profile', %L, 'warning', 'spam', 'terms', %L, 'x')$q$, tests.uid('alice'), 'CGU' || chr(10) || 'art. 3'),
  '%moderation_actions_ground_reference%', 'référence du fondement sans caractère de contrôle'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('profile', %L, 'warning', 'spam', 'terms', %L, 'x')$q$, tests.uid('alice'), repeat('r', 301)),
  '%moderation_actions_ground_reference%', 'référence du fondement limitée à 300 caractères'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('profile', %L, 'warning', 'spam', 'contrat', 'CGU', 'x')$q$, tests.uid('alice')),
  '%invalid input value for enum moderation_ground_type%', 'type de fondement : illegal ou terms'
);
select tests.affects(
  format('update public.moderation_actions set legal_hold = true where id = %L', :'a_remove'),
  1, 'un modérateur gèle une décision'
);
select tests.throws(
  format($q$update public.moderation_actions set statement = 'réécrit', legal_hold = false where id = %L$q$, :'a_remove'),
  '%permission denied%', 'le gel ne permet pas de réécrire la décision'
);
select tests.is(
  (select h.legal_hold from public.moderation_action_holds(array[:'a_remove'::uuid]) h), true,
  'moderation_action_holds : le modérateur lit le gel'
);
select tests.affects(
  format($q$update public.reports
            set authorities_notified_at = now() + interval '2 days', authorities_note = 'PHAROS, réf. 2026-42', legal_hold = true
            where id = %L$q$, :'r_post'),
  1, 'un modérateur note la transmission aux autorités et gèle le signalement'
);
select tests.ok(
  (select authorities_notified_at <= now() and legal_hold from public.reports where id = :'r_post'),
  'transmission aux autorités jamais datée dans le futur'
);
select tests.throws(
  format($q$update public.reports set status = 'dismissed' where id = %L$q$, :'r_post'),
  '%permission denied%', 'le statut d''un signalement ne change que par une décision'
);
select tests.throws(
  format($q$update public.reports set authorities_note = %L where id = %L$q$, 'note' || chr(9), :'r_post'),
  '%reports_authorities_note_length%', 'note de transmission sans caractère de contrôle'
);
select tests.logout();

select tests.login('alice');
select tests.throws(
  'select legal_hold from public.moderation_actions',
  '%permission denied%', 'la personne visée ne voit pas le gel de sa décision'
);
select tests.affects(
  format('update public.moderation_actions set legal_hold = false where id = %L', :'a_remove'),
  0, 'la personne visée ne peut pas lever le gel'
);
select tests.throws(
  format('select * from public.moderation_action_holds(array[%L]::uuid[])', :'a_remove'),
  'forbidden', 'moderation_action_holds réservé aux modérateurs'
);
select tests.is(
  (select ground_type::text || ' | ' || ground_reference || ' | ' || automated::text
   from public.moderation_actions where id = :'a_remove'),
  'illegal | Loi du 29 juillet 1881, art. 24 | false',
  'la personne visée lit le fondement et l''absence d''outil automatisé'
);
select tests.logout();

select tests.login('bob');
select tests.is(
  (select authorities_note from public.reports where id = :'r_post'), 'PHAROS, réf. 2026-42',
  'le signaleur voit la transmission aux autorités de son signalement'
);
select tests.affects(
  format('update public.reports set legal_hold = false where id = %L', :'r_post'),
  0, 'le signaleur ne peut pas modifier le suivi légal'
);
select tests.logout();

select tests.login('dave');
select tests.lives(
  format($q$insert into public.reports (target_type, target_id, reason) values ('profile', %L, 'moins_de_15_ans')$q$, tests.uid('carol')),
  'nouveau motif de signalement : personne de moins de 15 ans'
);
select tests.logout();

select tests.login_service();
select tests.lives(
  format('update public.moderation_actions set legal_hold = false where id = %L', :'a_remove'),
  'service_role : levée du gel possible'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Suspension : plus aucune publication ; lecture, export, signalement, suppression OK
-- -----------------------------------------------------------------------------
select tests.login('mod');
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
           values ('profile', %L, 'account_suspended', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'x')$q$, tests.uid('alice')),
  '%moderation_actions_suspension%', 'une suspension exige une date de fin'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement, suspended_until)
           values ('profile', %L, 'account_suspended', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'x', now() - interval '1 day')$q$, tests.uid('alice')),
  'invalid_suspension', 'une suspension doit se terminer dans le futur'
);
select tests.throws(
  format($q$insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement, suspended_until)
           values ('profile', %L, 'warning', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'x', now() + interval '1 day')$q$, tests.uid('alice')),
  '%moderation_actions_suspension%', 'suspended_until réservé aux suspensions'
);
insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement, suspended_until)
values ('profile', tests.uid('alice'), 'account_suspended', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24',
        'Compte suspendu 7 jours après plusieurs retraits.', now() + interval '7 days')
returning id as a_suspend \gset
select tests.logout();

select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as alice_avatar \gset
select tests.login('alice');
select tests.ok(
  (select suspended_until > now() from public.my_profile()),
  'la suspension est visible sur son propre profil'
);
select tests.is(public.is_active_user(), false, 'is_active_user() = faux pendant la suspension');
select tests.throws(
  $q$insert into public.posts (body, category) values ('Je suis de retour', 'discut')$q$,
  '%row-level security%', 'suspendu : publication de post refusée'
);
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_bob', 'commentaire'),
  '%row-level security%', 'suspendu : commentaire refusé'
);
select tests.throws(
  format('insert into public.post_likes (post_id) values (%L)', :'p_bob'),
  '%row-level security%', 'suspendu : like refusé'
);
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'coucou'),
  '%row-level security%', 'suspendu : message refusé'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title, company, city, description) values ('cdd', 'Offre', 'Entreprise test', 'Lyon', 'Description de l''offre')$q$,
  '%row-level security%', 'suspendu : offre refusée'
);
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('dave')),
  '%row-level security%', 'suspendu : demande d''ami refusée'
);
select tests.throws(
  $q$select public.create_community('commu-suspendue', 'Commu')$q$,
  'account_suspended', 'suspendu : création de communauté refusée (account_suspended)'
);
select tests.throws(
  format('select public.join_community(%L)', :'commu_bob'),
  'account_suspended', 'suspendu : adhésion à une communauté refusée'
);
select tests.throws(
  format('select public.get_or_create_dm(%L)', tests.uid('bob')),
  'account_suspended', 'suspendu : ouverture de conversation refusée'
);
select tests.affects(
  $q$update public.profiles set bio = 'nouvelle bio' where id = auth.uid()$q$,
  0, 'suspendu : profil non modifiable'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'post-media', :'alice_img2'),
  '%row-level security%', 'suspendu : envoi de média refusé'
);
select tests.throws(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'avatars', :'alice_avatar'),
  '%row-level security%', 'suspendu : envoi d''avatar refusé'
);
-- … mais peut toujours lire, exporter, signaler, supprimer, bloquer.
select tests.rows(format('select 1 from public.posts where id = %L', :'p_alice_pub'), 1, 'suspendu : lecture possible');
select tests.rows('select 1 from public.moderation_actions', 2, 'suspendu : lit les décisions le concernant');
select tests.is(
  jsonb_array_length(public.export_my_data() -> 'moderation_decisions'), 2,
  'suspendu : export possible, décisions incluses'
);
select tests.lives(
  format($q$insert into public.reports (target_type, target_id, reason) values ('profile', %L, 'harcelement')$q$, tests.uid('carol')),
  'suspendu : peut toujours signaler'
);
select tests.lives(format('select public.block_user(%L)', tests.uid('carol')), 'suspendu : peut toujours bloquer');
select tests.affects(format('delete from public.posts where id = %L', :'p_alice_pub'), 1, 'suspendu : peut supprimer ses contenus');
select tests.logout();

-- Levée anticipée (recours accepté).
select tests.login('mod');
insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
values ('profile', tests.uid('alice'), 'suspension_lifted', 'haine', 'illegal', 'Loi du 29 juillet 1881, art. 24', 'Recours accepté : suspension levée.');
select tests.logout();
select tests.login('alice');
select tests.is(public.is_active_user(), true, 'après levée : compte actif');
-- Mêmes opérations qu'au-dessus : seule la suspension faisait la différence.
select tests.lives(
  $q$insert into public.posts (body, category) values ('Merci pour le réexamen', 'moral')$q$,
  'après levée : publication de nouveau possible'
);
select tests.lives(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_bob', 'commentaire'),
  'après levée : commentaire possible'
);
select tests.lives(format('insert into public.post_likes (post_id) values (%L)', :'p_bob'), 'après levée : like possible');
select tests.lives(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'coucou'),
  'après levée : message possible'
);
select tests.lives(
  $q$insert into public.job_offers (contract, title, company, city, description) values ('cdd', 'Offre', 'Entreprise test', 'Lyon', 'Description de l''offre')$q$,
  'après levée : offre possible'
);
select tests.lives(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('dave')),
  'après levée : demande d''ami possible'
);
select tests.lives($q$select public.create_community('commu-suspendue', 'Commu')$q$, 'après levée : création de communauté possible');
select tests.lives(format('select public.join_community(%L)', :'commu_bob'), 'après levée : adhésion possible');
select tests.lives(format('select public.get_or_create_dm(%L)', tests.uid('bob')), 'après levée : conversation possible');
select tests.affects(
  $q$update public.profiles set bio = 'nouvelle bio' where id = auth.uid()$q$,
  1, 'après levée : profil modifiable'
);
select tests.lives(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'post-media', :'alice_img2'),
  'après levée : envoi de média possible'
);
select tests.lives(
  format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'avatars', :'alice_avatar'),
  'après levée : envoi d''avatar possible'
);
select tests.logout();

-- Un modérateur suspendu perd ses droits de modération.
select tests.login('mod');
insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement, suspended_until)
values ('profile', tests.uid('mod2'), 'account_suspended', 'autre', 'terms', 'Règles de la communauté', 'Abus de modération.', now() + interval '1 day');
select tests.logout();
select tests.login('mod2');
select tests.is(public.is_moderator(), false, 'un modérateur suspendu n''est plus modérateur');
select tests.is((select count(*) from public.reports), 0::bigint, 'un modérateur suspendu ne lit plus les signalements');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Retrait d'un profil et d'une communauté
-- -----------------------------------------------------------------------------
select tests.login('carol');
update public.profiles set bio = 'Bio injurieuse', city = 'Paris' where id = auth.uid();
select public.create_community('commu-de-carol', 'Commu de carol') as commu \gset
select tests.logout();
select tests.login('mod');
insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
values ('profile', tests.uid('carol'), 'content_removed', 'harcelement', 'terms', 'Règles de la communauté', 'Ta bio a été retirée.');
insert into public.moderation_actions (target_type, target_id, action, reason_category, ground_type, ground_reference, statement)
values ('community', :'commu', 'content_removed', 'spam', 'terms', 'Règles de la communauté', 'Communauté retirée pour spam.');
select tests.logout();
select tests.ok(
  (select bio is null and city is null and avatar_path is null and display_name = username
   from public.profiles where id = tests.uid('carol')),
  'retrait de profil : champs publics réinitialisés, compte conservé'
);
select tests.ok(not exists (select 1 from public.communities where id = :'commu'), 'retrait de communauté : supprimée');
select tests.is(
  (select count(*) from public.notifications where user_id = tests.uid('carol') and type = 'moderation'), 2::bigint,
  'carol est notifiée des deux décisions'
);

-- -----------------------------------------------------------------------------
-- Notices publiques (non-membres) : service_role uniquement, limite globale
-- -----------------------------------------------------------------------------
select tests.login_anon();
select tests.throws('select * from public.public_notices', '%permission denied%', 'anon ne lit pas les notices publiques');
select tests.throws(
  $q$insert into public.public_notices (target_url, reason, details, good_faith) values ('https://x', 'haine', 'y', true)$q$,
  '%permission denied%', 'anon ne peut pas insérer de notice (passer par le serveur)'
);
select tests.logout();

select tests.login('carol');
select tests.throws(
  $q$insert into public.public_notices (target_url, reason, details, good_faith) values ('https://x', 'haine', 'y', true)$q$,
  '%permission denied%', 'un membre ne peut pas insérer de notice directement'
);
select tests.logout();

select tests.login_service();
insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith,
                                   decision_note, acknowledged_at, legal_hold)
values ('Camille Martin', 'camille@example.test', 'https://entre-deux.example/post/123', 'haine',
        'Ce post appelle à la haine contre un groupe de personnes.', true, 'forgé', now() - interval '1 day', true)
returning id as notice \gset
select tests.ok(
  (select decision_note is null and acknowledged_at is null and not legal_hold and status = 'open'
   from public.public_notices where id = :'notice'),
  'notice : décision, accusé et gel remis à zéro à la création'
);
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
     values ('Camille', 'camille@example.test', 'https://x', 'haine', 'y', false)$q$,
  '%public_notices_good_faith%', 'la déclaration de bonne foi est obligatoire'
);
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
     values ('Camille', 'pas-un-email', 'https://x', 'haine', 'y', true)$q$,
  '%public_notices_reporter_email_format%', 'e-mail invalide refusé'
);
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
     values ('Camille', 'camille@example.test', 'https://x', 'spam', 'y', true)$q$,
  '%invalid input value for enum notice_reason%', 'motif hors liste D3 refusé'
);
select tests.throws(
  $q$insert into public.public_notices (target_url, reason, details, good_faith) values ('https://x', 'haine', 'y', true)$q$,
  '%public_notices_contact_required%', 'nom et e-mail obligatoires (motif haine)'
);
select tests.throws(
  $q$insert into public.public_notices (reporter_name, target_url, reason, details, good_faith)
     values ('Camille', 'https://x', 'terrorisme', 'y', true)$q$,
  '%public_notices_contact_required%', 'e-mail obligatoire (motif terrorisme)'
);
select tests.lives(
  $q$insert into public.public_notices (target_url, reason, details, good_faith)
     values ('https://entre-deux.example/post/9', 'abus_sexuel_mineur', 'Image pédocriminelle.', true)$q$,
  'abus sexuel sur mineur : notice anonyme acceptée (art. 16 §2 c DSA)'
);
select tests.logout();

select tests.login('carol');
select tests.rows('select 1 from public.public_notices', 0, 'un membre ne lit pas les notices publiques');
select tests.affects(
  format($q$update public.public_notices set status = 'dismissed', decision_note = 'x' where id = %L$q$, :'notice'),
  0, 'un membre ne peut pas traiter une notice'
);
select tests.logout();

select tests.login('mod');
select tests.rows('select 1 from public.public_notices', 2, 'un modérateur lit les notices publiques');
select tests.throws(
  format($q$update public.public_notices set details = 'modifié' where id = %L$q$, :'notice'),
  '%permission denied%', 'le contenu d''une notice n''est pas modifiable'
);
select tests.throws(
  format($q$update public.public_notices set resolved_at = now() - interval '1 year' where id = %L$q$, :'notice'),
  '%permission denied%', 'resolved_at posé par le serveur uniquement'
);
select tests.affects(
  format($q$update public.public_notices set acknowledged_at = now() - interval '3 days' where id = %L$q$, :'notice'),
  1, 'accusé de réception enregistré'
);
select tests.ok(
  (select acknowledged_at > now() - interval '1 minute' from public.public_notices where id = :'notice'),
  'accusé de réception horodaté par le serveur (pas de date antérieure)'
);
update public.public_notices set acknowledged_at = null where id = :'notice';
select tests.ok(
  (select acknowledged_at is not null from public.public_notices where id = :'notice'),
  'accusé de réception définitif une fois posé'
);
select tests.throws(
  format($q$update public.public_notices set status = 'actioned' where id = %L$q$, :'notice'),
  '%public_notices_decision_required%', 'clore une notice exige une décision motivée'
);
select tests.affects(
  format($q$update public.public_notices
            set status = 'actioned', decision_note = 'Contenu retiré : provocation à la haine (loi du 29 juillet 1881, art. 24).',
                authorities_notified_at = now() + interval '1 day', authorities_note = 'PHAROS, réf. 2026-123',
                legal_hold = true
            where id = %L$q$, :'notice'),
  1, 'un modérateur clôt la notice avec sa décision, la transmission aux autorités et un gel'
);
select tests.ok(
  (select resolved_at is not null and authorities_notified_at <= now() and legal_hold
   from public.public_notices where id = :'notice'),
  'resolved_at posé par le serveur ; transmission jamais datée dans le futur'
);
select tests.affects(
  format($q$update public.public_notices set decision_notified_at = now() where id = %L$q$, :'notice'),
  1, 'notification de la décision enregistrée'
);
select tests.throws(
  format($q$update public.public_notices set authorities_note = %L where id = %L$q$, repeat('n', 301), :'notice'),
  '%public_notices_authorities_note_length%', 'note de transmission limitée à 300 caractères'
);
select tests.logout();

-- Limite globale : 300 notices par 24 h, tous expéditeurs confondus.
insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
select 'Expéditeur ' || i, 'notice' || i || '@example.test', 'https://entre-deux.example/post/' || i, 'arnaque',
       'Notice ' || i, true
from generate_series(1, 298) as i;
select tests.login_service();
select tests.throws(
  $q$insert into public.public_notices (reporter_name, reporter_email, target_url, reason, details, good_faith)
     values ('Dernier', 'dernier@example.test', 'https://x', 'arnaque', 'une de trop', true)$q$,
  'rate_limited', 'notices publiques : 301e en 24 h refusée (rate_limited)'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Export : uniquement ses propres données
-- -----------------------------------------------------------------------------
select tests.login('bob');
select public.export_my_data() as bob_export \gset
select tests.is(jsonb_array_length(:'bob_export'::jsonb -> 'reports'), 2, 'export : les signalements faits par bob');
select tests.is(jsonb_array_length(:'bob_export'::jsonb -> 'moderation_decisions'), 0, 'export : aucune décision visant d''autres personnes');
select tests.ok(
  not exists (
    select 1 from jsonb_array_elements(:'bob_export'::jsonb -> 'reports') r
    where r ? 'resolved_by' or r ? 'reporter_id'
  ),
  'export : l''identité des modérateurs n''apparaît pas'
);
select tests.logout();
select tests.login('alice');
select public.export_my_data() as alice_export \gset
select tests.is(jsonb_array_length(:'alice_export'::jsonb -> 'reports'), 1, 'export d''alice : son seul signalement (pas ceux qui la visent)');
select tests.ok(
  not exists (
    select 1 from jsonb_array_elements(:'alice_export'::jsonb -> 'moderation_decisions') d where d ? 'moderator_id'
  ),
  'export : décisions sans identité du modérateur'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Suppression du compte d'un modérateur : le journal reste (anonymisé)
-- -----------------------------------------------------------------------------
select tests.uid('mod') as mod_id \gset
set local role supabase_auth_admin;
delete from auth.users where id = :'mod_id';
reset role;
select tests.ok(
  (select moderator_id is null from public.moderation_actions where id = :'a_remove'),
  'compte modérateur supprimé : décisions conservées, moderator_id anonymisé'
);
select tests.ok(
  (select resolved_by is null from public.reports where id = :'r_post'),
  'compte modérateur supprimé : resolved_by anonymisé'
);

rollback;
