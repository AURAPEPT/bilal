-- =============================================================================
-- Scénario 97 : durées de conservation (run_retention), archive LCEN, comptes
-- inactifs, preuves retirées, fichiers orphelins, destinataires actifs (DSA 24 §3)
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('mod');
select tests.make_moderator('mod');
select tests.create_user('olivia');
select tests.create_user('yann');
select tests.create_user('victor');
select tests.create_user('xavier');
select tests.create_user('wendy');
select tests.create_user('henri');

-- -----------------------------------------------------------------------------
-- Droits : tout est réservé au service_role
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.throws('select public.run_retention()', '%permission denied%', 'run_retention : interdit aux membres');
select tests.throws('select * from public.list_orphan_media()', '%permission denied%', 'list_orphan_media : interdit aux membres');
select tests.throws(
  format('select public.record_member_activity(%L)', tests.uid('bob')),
  '%permission denied%', 'record_member_activity : interdit aux membres'
);
select tests.throws('select * from public.claim_inactive_accounts_to_warn()', '%permission denied%', 'comptes inactifs : liste interdite aux membres');
select tests.throws('select public.mark_inactivity_warned(array[]::uuid[])', '%permission denied%', 'comptes inactifs : marquage interdit aux membres');
select tests.throws('select * from public.inactive_accounts_to_delete()', '%permission denied%', 'comptes inactifs : suppression interdite aux membres');
select tests.throws('select * from public.average_monthly_active_members()', 'forbidden', 'destinataires actifs : réservé aux modérateurs');
select tests.throws('select 1 from public.moderation_evidence', '%permission denied%', 'preuves : table inaccessible aux membres');
select tests.throws('select 1 from private.legal_retention', '%permission denied%', 'archive LCEN : inaccessible aux membres');
select tests.logout();

select tests.login('mod');
select tests.throws('select public.run_retention()', '%permission denied%', 'run_retention : interdit même aux modérateurs');
select tests.throws('select 1 from public.moderation_evidence', '%permission denied%', 'preuves : inaccessibles aux modérateurs (service_role seulement)');
select tests.logout();

select tests.login_anon();
select tests.throws('select public.run_retention()', '%permission denied%', 'run_retention : interdit aux visiteurs');
select tests.throws('select * from public.average_monthly_active_members()', '%permission denied%', 'destinataires actifs : interdit aux visiteurs');
select tests.logout();

select tests.is((select public from storage.buckets where id = 'moderation-evidence'), false, 'bucket moderation-evidence privé');
select tests.ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and (coalesce(qual, '') || coalesce(with_check, '')) like '%moderation-evidence%'
  ),
  'bucket moderation-evidence : aucune politique (service_role seulement)'
);

-- -----------------------------------------------------------------------------
-- Activité (art. 24 §3 DSA + comptes inactifs)
-- -----------------------------------------------------------------------------
select tests.login_service();
select tests.lives(format('select public.record_member_activity(%L)', tests.uid('alice')), 'service_role : activité du jour enregistrée');
select tests.lives(format('select public.record_member_activity(%L)', tests.uid('alice')), 'record_member_activity : idempotente');
select tests.lives(format('select public.record_member_activity(%L)', gen_random_uuid()), 'record_member_activity : compte inconnu ignoré');
select tests.logout();
select tests.is(
  (select last_active_on from private.account_activity where user_id = tests.uid('alice')),
  (now() at time zone 'Europe/Paris')::date, 'activité : jour de la dernière activité (heure de Paris)'
);
select tests.is((select count(*) from private.active_member_months where user_id = tests.uid('alice')), 1::bigint, 'activité : une ligne par mois et par membre');
select tests.is((select count(*) from private.account_activity), 1::bigint, 'activité : rien pour un compte inconnu');

select date_trunc('month', now() at time zone 'Europe/Paris')::date as m0 \gset
insert into private.monthly_active_members (month, active_members)
select (:'m0'::date - make_interval(months => x.k))::date, x.v
from (values (2, 10), (3, 20), (4, 30), (5, 40), (6, 50), (7, 60)) x(k, v);
insert into private.active_member_months (month, user_id)
select (:'m0'::date - interval '1 month')::date, tests.uid(n) from unnest(array['alice', 'bob', 'carol']) n;

select tests.login('mod');
select tests.is(
  (select months_counted || ' | ' || average_active_members from public.average_monthly_active_members()),
  '6 | 25.5', 'moyenne des 6 derniers mois complets (mois en cours et 7e mois exclus, mois non encore agrégé compté)'
);
select tests.logout();
select tests.login_service();
select tests.is((select months_counted from public.average_monthly_active_members()), 6, 'moyenne : accessible au service_role');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Archive LCEN à la suppression d'un compte (décret n° 2021-1362)
-- -----------------------------------------------------------------------------
select tests.uid('carol') as carol_id \gset
set local role supabase_auth_admin;
delete from auth.users where id = :'carol_id';
reset role;
select tests.is(
  (select username || ' | ' || email from private.legal_retention where user_id = :'carol_id'),
  'carol | carol@example.test', 'suppression de compte : identifiant, pseudo et e-mail archivés'
);
select tests.is((select count(*) from private.legal_retention), 1::bigint, 'archive : une ligne par compte supprimé');

-- -----------------------------------------------------------------------------
-- Données à purger (dates reculées sans déclencheurs : session_replication_role)
-- -----------------------------------------------------------------------------
select tests.login('bob');
insert into public.job_offers (contract, title, company, city, description)
values ('cdi', 'Offre ancienne', 'Entreprise test', 'Lyon', 'Description de l''offre') returning id as o_old \gset
insert into public.job_offers (contract, title, company, city, description)
values ('cdi', 'Offre récente', 'Entreprise test', 'Lyon', 'Description de l''offre') returning id as o_recent \gset
select tests.logout();
select tests.login('alice');
insert into public.offer_interests (offer_id) values (:'o_old');
insert into public.offer_interests (offer_id) values (:'o_recent');
select tests.logout();

select tests.uid('alice') as alice_id, tests.uid('bob') as bob_id, tests.uid('mod') as mod_id, tests.uid('henri') as henri_id,
       tests.uid('victor') as victor_id \gset
select gen_random_uuid() as t1, gen_random_uuid() as t2, gen_random_uuid() as t3, gen_random_uuid() as t4,
       gen_random_uuid() as t5, gen_random_uuid() as t6, gen_random_uuid() as t7, gen_random_uuid() as t8,
       gen_random_uuid() as f1, gen_random_uuid() as f2, gen_random_uuid() as f3, gen_random_uuid() as f4,
       gen_random_uuid() as f5, gen_random_uuid() as f6, gen_random_uuid() as f7, gen_random_uuid() as f8 \gset

set local session_replication_role = replica;

update private.legal_retention set deleted_at = now() - interval '13 months' where user_id = :'carol_id';
insert into private.legal_retention (user_id, username, email, deleted_at, legal_hold) values
  (gen_random_uuid(), 'ancien', 'ancien@example.test', now() - interval '6 years', false),
  (gen_random_uuid(), 'gele', 'gele@example.test', now() - interval '6 years', true);

insert into public.notifications (user_id, actor_id, type, created_at) values
  (:'alice_id', :'bob_id', 'friend_request', now() - interval '4 months'),
  (:'alice_id', :'bob_id', 'friend_request', now() - interval '2 months');

update public.job_offers set created_at = now() - interval '5 months', expires_at = now() - interval '4 months' where id = :'o_old';
update public.job_offers set created_at = now() - interval '2 months', expires_at = now() - interval '1 month' where id = :'o_recent';

insert into private.rate_limit_events (user_id, action, created_at) values (:'alice_id', 'test', now() - interval '26 hours');

-- Signalements
insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason, status, resolved_at, created_at, legal_hold, content_snapshot)
values
  (:'bob_id', 'post', :'t1', :'alice_id', 'spam', 'actioned', now() - interval '13 months', now() - interval '14 months', false, '{}'),
  (:'bob_id', 'post', :'t2', :'alice_id', 'spam', 'actioned', now() - interval '13 months', now() - interval '14 months', false, '{}'),
  (:'bob_id', 'post', :'t3', :'alice_id', 'spam', 'dismissed', now() - interval '7 months', now() - interval '8 months', false, '{}'),
  (:'bob_id', 'post', :'t4', :'alice_id', 'spam', 'dismissed', now() - interval '5 months', now() - interval '6 months', false, '{}'),
  (:'bob_id', 'post', :'t5', :'alice_id', 'spam', 'open', null, now() - interval '3 years', false,
    jsonb_build_object('body', 'x', 'media', jsonb_build_array(jsonb_build_object('path', :'bob_id' || '/' || :'f4' || '.mp4', 'kind', 'video')))),
  (:'bob_id', 'post', :'t6', :'alice_id', 'spam', 'dismissed', now() - interval '7 months', now() - interval '8 months', true, '{}'),
  (:'bob_id', 'post', :'t7', :'alice_id', 'spam', 'actioned', now() - interval '13 months', now() - interval '14 months', true, '{}');
select id as r1 from public.reports where target_id = :'t1' \gset
select id as r2 from public.reports where target_id = :'t2' \gset
select id as r3 from public.reports where target_id = :'t3' \gset
select id as r6 from public.reports where target_id = :'t6' \gset

-- Décisions
insert into public.moderation_actions
  (moderator_id, target_type, target_id, target_user_id, report_id, action, reason_category, ground_type, ground_reference,
   statement, suspended_until, created_at, legal_hold)
values
  (:'mod_id', 'post', :'t1', :'alice_id', :'r1', 'content_removed', 'spam', 'terms', 'CGU', 'd1', null, now() - interval '13 months', false),
  (:'mod_id', 'post', :'t2', :'alice_id', :'r2', 'content_removed', 'spam', 'terms', 'CGU', 'd2', null, now() - interval '13 months', true),
  (:'mod_id', 'post', :'t3', :'alice_id', :'r3', 'report_dismissed', 'spam', 'terms', 'CGU', 'd3', null, now() - interval '7 months', false),
  (:'mod_id', 'post', :'t6', :'alice_id', :'r6', 'report_dismissed', 'spam', 'terms', 'CGU', 'd6', null, now() - interval '7 months', false),
  (:'mod_id', 'profile', :'alice_id', :'alice_id', null, 'account_suspended', 'spam', 'terms', 'CGU', 'd7', now() + interval '1 month', now() - interval '13 months', false),
  (:'mod_id', 'profile', :'alice_id', :'alice_id', null, 'account_suspended', 'spam', 'terms', 'CGU', 'd8', 'infinity', now() - interval '30 months', false),
  (:'mod_id', 'profile', :'alice_id', :'alice_id', null, 'suspension_lifted', 'spam', 'terms', 'CGU', 'd9', null, now() - interval '15 months', false),
  (:'mod_id', 'profile', gen_random_uuid(), null, null, 'account_suspended', 'spam', 'terms', 'CGU', 'd10', 'infinity', now() - interval '3 years', false),
  (:'mod_id', 'post', :'t8', :'bob_id', null, 'content_removed', 'terrorisme', 'illegal', 'Règlement (UE) 2021/784', 'dE', null, now() - interval '13 months', false),
  (:'mod_id', 'profile', :'alice_id', :'alice_id', null, 'warning', 'spam', 'terms', 'CGU', 'd11', null, now() - interval '11 months', false),
  (:'mod_id', 'profile', :'henri_id', :'henri_id', null, 'warning', 'spam', 'terms', 'CGU', 'dH', null, now() - interval '1 month', true);
select id as d_e from public.moderation_actions where statement = 'dE' \gset

-- Notices publiques
insert into public.public_notices
  (reporter_name, reporter_email, target_url, reason, details, good_faith, status, decision_note, resolved_at, created_at, legal_hold)
values
  ('A', 'a@example.test', 'https://exemple.test/1', 'haine', 'd', true, 'dismissed', 'x', now() - interval '7 months', now() - interval '8 months', false),
  ('A', 'a@example.test', 'https://exemple.test/2', 'haine', 'd', true, 'actioned', 'x', now() - interval '13 months', now() - interval '14 months', false),
  ('A', 'a@example.test', 'https://exemple.test/3', 'haine', 'd', true, 'actioned', 'x', now() - interval '6 months', now() - interval '7 months', false),
  ('A', 'a@example.test', 'https://exemple.test/4', 'haine', 'd', true, 'open', null, null, now() - interval '2 years', false),
  ('A', 'a@example.test', 'https://exemple.test/5', 'haine', 'd', true, 'dismissed', 'x', now() - interval '7 months', now() - interval '8 months', true);

-- Preuves (règlement 2021/784)
insert into public.moderation_evidence (moderation_action_id, removal_order_reference, content, storage_paths, retain_until, legal_hold)
values
  (null, 'Injonction 1', '{"body": "e1"}', '{}', now() - interval '1 day', false),
  (null, 'Injonction 2', '{"body": "e2"}', '{}', now() - interval '1 day', true),
  (:'d_e', 'Injonction 3', '{"body": "e3"}', array[:'d_e' || '/' || :'f6' || '.jpg'], now() + interval '1 month', false);

-- Fichiers
update public.profiles set avatar_path = :'alice_id' || '/' || :'f1' || '.jpg' where id = :'alice_id';
update public.profiles set avatar_path = :'victor_id' || '/' || :'f8' || '.jpg' where id = :'victor_id';
insert into storage.objects (bucket_id, name, created_at) values
  ('avatars', :'alice_id' || '/' || :'f1' || '.jpg', now() - interval '2 days'),
  ('avatars', :'alice_id' || '/' || :'f2' || '.png', now() - interval '2 days'),
  ('post-media', :'alice_id' || '/' || :'f3' || '.jpg', now() - interval '1 hour'),
  ('post-media', :'bob_id' || '/' || :'f4' || '.mp4', now() - interval '2 days'),
  ('message-media', :'bob_id' || '/' || :'f5' || '.webp', now() - interval '2 days'),
  ('moderation-evidence', :'d_e' || '/' || :'f6' || '.jpg', now() - interval '2 days'),
  ('moderation-evidence', :'d_e' || '/' || :'f7' || '.jpg', now() - interval '2 days'),
  ('avatars', :'victor_id' || '/' || :'f8' || '.jpg', now() - interval '3 years');

-- Comptes inactifs
update auth.users set created_at = now() - interval '3 years', last_sign_in_at = now() - interval '23 months' - interval '5 days'
where id in (tests.uid('olivia'), tests.uid('yann'));
update auth.users set created_at = now() - interval '3 years', last_sign_in_at = now() - interval '25 months'
where id in (tests.uid('victor'), tests.uid('xavier'), tests.uid('wendy'), tests.uid('henri'));
insert into private.account_activity (user_id, last_active_on, inactivity_notice_sent_at) values
  (tests.uid('victor'), (now() - interval '25 months')::date, now() - interval '31 days'),
  (tests.uid('xavier'), (now() - interval '25 months')::date, now() - interval '10 days'),
  (tests.uid('wendy'), (now() - interval '25 months')::date, now() - interval '31 days'),
  (tests.uid('henri'), (now() - interval '25 months')::date, null);

set local session_replication_role = origin;

-- -----------------------------------------------------------------------------
-- Export (art. 15 RGPD) : décisions me concernant, sans modérateur ni classement
-- -----------------------------------------------------------------------------
select tests.login('alice');
select public.export_my_data() as alice_export \gset
select tests.logout();
select tests.is(
  jsonb_array_length(:'alice_export'::jsonb -> 'moderation_decisions'), 6,
  'export : les décisions visant alice (hors classements sans suite)'
);
select tests.ok(
  not exists (
    select 1 from jsonb_array_elements(:'alice_export'::jsonb -> 'moderation_decisions') e
    where e ? 'moderator_id' or e ->> 'action' = 'report_dismissed' or not (e ? 'ground_reference')
  ),
  'export : fondement inclus, ni identité du modérateur ni classement sans suite'
);
select tests.is(
  (:'alice_export'::jsonb -> 'activity' ->> 'last_active_on')::date, (now() at time zone 'Europe/Paris')::date,
  'export : dernière activité incluse'
);
select tests.is(
  jsonb_array_length(:'alice_export'::jsonb -> 'activity' -> 'active_months'), 2,
  'export : mois d''activité inclus'
);

-- -----------------------------------------------------------------------------
-- run_retention()
-- -----------------------------------------------------------------------------
select tests.login_service();
select public.run_retention() as ret \gset
select tests.logout();

select tests.is((:'ret'::jsonb ->> 'notifications')::int, 1, 'notifications : plus de 3 mois purgées');
select tests.is((:'ret'::jsonb ->> 'job_offers')::int, 1, 'offres : purgées 3 mois après expiration');
select tests.is((:'ret'::jsonb ->> 'offer_interests')::int, 1, 'offres : intérêts purgés avec l''offre');
select tests.is((:'ret'::jsonb ->> 'moderation_actions')::int, 4, 'décisions : 4 purgées (1 an, fin de suspension, levée, compte supprimé)');
select tests.is((:'ret'::jsonb ->> 'reports_actioned')::int, 1, 'signalements suivis d''une mesure : 1 purgé');
select tests.is((:'ret'::jsonb ->> 'dismissals')::int, 1, 'classements sans suite : 1 décision purgée');
select tests.is((:'ret'::jsonb ->> 'reports_dismissed')::int, 1, 'signalements classés : 1 purgé');
select tests.is((:'ret'::jsonb ->> 'public_notices')::int, 2, 'notices : classée (6 mois) et traitée (1 an) purgées');
select tests.is((:'ret'::jsonb ->> 'moderation_evidence')::int, 1, 'preuves : purgées à échéance');
select tests.is((:'ret'::jsonb ->> 'legal_retention_deleted')::int, 1, 'archive LCEN : e-mail supprimé à 5 ans');
select tests.is((:'ret'::jsonb ->> 'legal_retention_pseudonymised')::int, 1, 'archive LCEN : identifiant et pseudo effacés à 1 an');
select tests.is((:'ret'::jsonb ->> 'rate_limit_events')::int, 1, 'journal des limites : plus de 25 h purgé');
select tests.is((:'ret'::jsonb ->> 'active_months_aggregated')::int, 1, 'destinataires actifs : mois terminé agrégé');
select tests.is((:'ret'::jsonb ->> 'active_member_rows')::int, 3, 'destinataires actifs : lignes par membre supprimées après agrégation');

select tests.ok(not exists (select 1 from public.job_offers where id = :'o_old'), 'offre expirée depuis 4 mois supprimée');
select tests.ok(exists (select 1 from public.job_offers where id = :'o_recent'), 'offre expirée depuis 1 mois conservée');
select tests.is((select count(*) from public.notifications where type = 'friend_request'), 1::bigint, 'notification de 2 mois conservée');
select tests.is(
  (select string_agg(statement, ',' order by statement) from public.moderation_actions),
  'd11,d2,d6,d7,dE,dH',
  'décisions conservées : récentes, suspension en cours, gelées, liées à un signalement gelé ou à une preuve conservée'
);
select tests.is(
  (select string_agg(r.status::text || ':' || r.legal_hold::text, ',' order by r.created_at, r.status::text, r.legal_hold::text) from public.reports r),
  'open:false,actioned:false,actioned:true,dismissed:true,dismissed:false',
  'signalements conservés : ouvert (jamais purgé), lié à une décision gelée, gelés, classement récent'
);
select tests.is(
  (select string_agg(target_url, ',' order by target_url) from public.public_notices),
  'https://exemple.test/3,https://exemple.test/4,https://exemple.test/5',
  'notices conservées : traitée récente, ouverte, gelée'
);
select tests.is(
  (select string_agg(removal_order_reference, ',' order by removal_order_reference) from public.moderation_evidence),
  'Injonction 2,Injonction 3', 'preuves conservées : gelée, non échue'
);
select tests.ok(
  (select user_id is null and username is null and email = 'carol@example.test' from private.legal_retention where email like 'carol%'),
  'archive de carol (13 mois) : seul l''e-mail reste'
);
select tests.is(
  (select string_agg(coalesce(username, '-'), ',' order by username nulls first) from private.legal_retention),
  '-,gele', 'archive : ligne de 6 ans gelée conservée'
);
select tests.is(
  (select active_members from private.monthly_active_members where month = (:'m0'::date - interval '1 month')::date), 3,
  'agrégat du mois dernier : 3 membres actifs'
);
select tests.is((select count(*) from private.active_member_months), 1::bigint, 'seul le mois en cours reste détaillé');
select tests.login('mod');
select tests.is(
  (select average_active_members from public.average_monthly_active_members()), 25.5,
  'moyenne inchangée après agrégation'
);
select tests.logout();

select tests.login_service();
select public.run_retention() as ret2 \gset
select tests.logout();
select tests.is(
  (select sum(value::bigint) from jsonb_each_text(:'ret2'::jsonb) where key <> 'ran_at'), 0::numeric,
  'run_retention : idempotente (second passage sans effet)'
);

-- -----------------------------------------------------------------------------
-- Fichiers orphelins (liste seulement)
-- -----------------------------------------------------------------------------
select tests.login_service();
select tests.is(
  (select string_agg(bucket_id || ':' || split_part(name, '/', 2), ',' order by bucket_id)
   from public.list_orphan_media()),
  'avatars:' || :'f2' || '.png,message-media:' || :'f5' || '.webp,moderation-evidence:' || :'f7' || '.jpg',
  'orphelins de plus de 24 h : ni avatar utilisé, ni média cité dans un signalement, ni preuve conservée, ni envoi récent'
);
select tests.is(
  (select string_agg(split_part(name, '/', 2), ',' order by name) from public.list_orphan_media(p_older_than => '0 seconds', p_owner => :'alice_id')),
  (select string_agg(x, ',' order by x) from unnest(array[:'f2' || '.png', :'f3' || '.jpg']) x),
  'orphelins d''un dossier, sans délai : seulement les fichiers non référencés de ce membre'
);
select tests.rows('select 1 from public.list_orphan_media(p_limit => 1)', 1, 'orphelins : nombre limité par appel');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Comptes inactifs : prévenance (~30 jours avant) puis suppression (2 ans)
-- -----------------------------------------------------------------------------
select tests.login_service();
select tests.lives(format('select public.record_member_activity(%L)', tests.uid('wendy')), 'wendy revient avant la suppression');
create temp table claimed1 on commit drop as select * from public.claim_inactive_accounts_to_warn();
select tests.logout();
select tests.is(
  (select string_agg(email, ',' order by email) from claimed1), 'olivia@example.test,yann@example.test',
  'prévenance : inactifs depuis ~23 mois, ni déjà prévenus, ni revenus, ni visés par un gel'
);
select tests.ok(
  (select bool_and(deletion_planned_on >= (now() at time zone 'Europe/Paris')::date + 30) from claimed1),
  'prévenance : date de suppression annoncée au moins 30 jours plus tard'
);
select tests.ok(
  (select inactivity_notice_sent_at is null from private.account_activity where user_id = tests.uid('wendy')),
  'une nouvelle activité annule la prévenance'
);
select tests.login_service();
select tests.rows('select 1 from public.claim_inactive_accounts_to_warn()', 0, 'prévenance : pas de double envoi (réservation d''une heure)');
select tests.is(
  public.mark_inactivity_warned(array[tests.uid('olivia'), tests.uid('alice')]), 1,
  'marquage : seulement les comptes réservés'
);
select tests.logout();
select tests.ok(
  (select inactivity_notice_sent_at is not null and inactivity_notice_claimed_at is null
   from private.account_activity where user_id = tests.uid('olivia')),
  'prévenance horodatée'
);
update private.account_activity set inactivity_notice_claimed_at = now() - interval '2 hours' where user_id = tests.uid('yann');
select tests.login_service();
select tests.is(
  (select string_agg(email, ',') from public.claim_inactive_accounts_to_warn()), 'yann@example.test',
  'envoi échoué : compte proposé de nouveau quand la réservation expire'
);
create temp table to_delete on commit drop as select * from public.inactive_accounts_to_delete();
select tests.rows(
  format('select 1 from public.list_orphan_media(p_older_than => %L, p_owner => %L)', '0 seconds', :'victor_id'),
  0, 'avant suppression : l''avatar de victor est référencé'
);
select tests.logout();
select tests.is(
  (select array_agg(user_id) from to_delete), array[tests.uid('victor')],
  'suppression : prévenu depuis 30 jours et toujours inactif (ni xavier prévenu il y a 10 jours, ni wendy revenue, ni henri gelé)'
);

-- Comme la tâche planifiée : auth.admin.deleteUser (GoTrue), puis fichiers orphelins.
set local role supabase_auth_admin;
delete from auth.users where id = :'victor_id';
reset role;
select tests.ok(
  exists (select 1 from private.legal_retention where user_id = :'victor_id' and email = 'victor@example.test'),
  'suppression pour inactivité : archive LCEN'
);
select tests.ok(not exists (select 1 from private.account_activity where user_id = :'victor_id'), 'suivi d''activité supprimé avec le compte');
select tests.login_service();
select tests.rows(
  format('select 1 from public.list_orphan_media(p_older_than => %L, p_owner => %L)', '0 seconds', :'victor_id'),
  1, 'après suppression : ses fichiers sont à supprimer (API Storage)'
);
select tests.logout();

rollback;
