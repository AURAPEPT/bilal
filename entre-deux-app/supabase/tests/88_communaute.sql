-- =============================================================================
-- Scénario 88 : communauté (migration 9)
--   1. Sorties « Je viens » : RLS, blocages, compteur, changement de catégorie, limites,
--      cascades, export RGPD.
--   2. « Coups de pouce » (profiles.help_topics) : liste fermée, 5 au plus, sans doublon,
--      droits de colonnes, recherche « Qui peut m'aider ? », membres bloqués invisibles.
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');
select tests.create_user('eve');
select tests.create_user('fred');
select tests.create_user('newbie', false);

-- alice et bob sont amis (préparé en superutilisateur).
insert into public.friendships (requester_id, addressee_id, status, responded_at)
values (tests.uid('alice'), tests.uid('bob'), 'accepted', now());
-- dave est suspendu (posé par la modération en temps normal).
update public.profiles set suspended_until = now() + interval '7 days' where id = tests.uid('dave');

-- =============================================================================
-- 1. Sorties
-- =============================================================================
select tests.login('alice');
insert into public.posts (body, category) values ('Ciné samedi 20 h, qui vient ?', 'sortie')
  returning id as p_sortie \gset
insert into public.posts (body, category, visibility) values ('Pique-nique entre potes', 'sortie', 'friends')
  returning id as p_amis \gset
insert into public.posts (body, category) values ('Astuce : relis ta lettre à voix haute', 'tip')
  returning id as p_tip \gset
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 0,
  'participant_count vaut 0 à la création'
);
select tests.throws(
  $q$insert into public.posts (body, category, participant_count) values ('x', 'sortie', 50)$q$,
  '%permission denied%', 'impossible de fixer participant_count à la création'
);
select tests.throws(
  format('update public.posts set participant_count = 99 where id = %L', :'p_sortie'),
  '%permission denied%', 'l''auteur ne peut pas modifier participant_count'
);
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  '%row-level security%', 'l''auteur ne peut pas « venir » à sa propre sortie'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- bob (ami) vient
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'un membre peut dire « Je viens » à une sortie publique'
);
select tests.is(
  (select user_id from public.post_participants where post_id = :'p_sortie'), tests.uid('bob'),
  'user_id vaut auth.uid() par défaut'
);
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_amis'),
  'un ami peut venir à une sortie « friends »'
);
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 1,
  'compteur : +1 quand bob vient'
);
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  '%duplicate key%', 'impossible de venir deux fois à la même sortie'
);
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_tip'),
  '%row-level security%', 'impossible de « venir » à un post qui n''est pas une sortie'
);
select tests.throws(
  format('insert into public.post_participants (post_id, user_id) values (%L, %L)', :'p_sortie', tests.uid('carol')),
  '%row-level security%', 'impossible d''inscrire quelqu''un d''autre'
);
select tests.throws(
  format($q$insert into public.post_participants (post_id, created_at) values (%L, '2020-01-01')$q$, :'p_tip'),
  '%permission denied%', 'impossible d''antidater une participation'
);
select tests.throws(
  format('update public.post_participants set post_id = %L where post_id = %L', :'p_tip', :'p_sortie'),
  '%permission denied%', 'une participation ne se modifie pas'
);
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', gen_random_uuid()),
  '%row-level security%', 'impossible de venir à une sortie inexistante'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- carol (pas amie d'alice) : sortie publique oui, sortie « friends » non
-- -----------------------------------------------------------------------------
select tests.login('carol');
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_amis'),
  '%row-level security%', 'impossible de venir à une sortie qu''on ne peut pas voir'
);
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L', :'p_amis'),
  0, 'les participants d''une sortie invisible restent invisibles'
);
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'carol vient à la sortie publique'
);
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L', :'p_sortie'),
  2, 'un membre voit la liste des participants d''une sortie visible'
);
select tests.affects(
  format('delete from public.post_participants where post_id = %L and user_id = %L', :'p_sortie', tests.uid('bob')),
  0, 'impossible de retirer la participation de quelqu''un d''autre'
);
select tests.logout();

select tests.login('alice');
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 2,
  'compteur : 2 participants'
);
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L', :'p_sortie'),
  2, 'l''auteur voit qui vient'
);
select tests.affects(
  format('delete from public.post_participants where post_id = %L', :'p_sortie'),
  0, 'l''auteur ne peut pas retirer les participants'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Comptes suspendus, pas encore inscrits, visiteurs
-- -----------------------------------------------------------------------------
select tests.login('dave');
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  '%row-level security%', 'un compte suspendu ne peut pas dire « Je viens »'
);
select tests.logout();
select tests.login('newbie');
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  '%row-level security%', 'un compte sans profil terminé ne peut pas dire « Je viens »'
);
select tests.logout();
select tests.login_anon();
select tests.throws(
  'select 1 from public.post_participants', '%permission denied%',
  'visiteur non connecté : aucune lecture des participants'
);
select tests.throws(
  format('insert into public.post_participants (post_id, user_id) values (%L, %L)', :'p_sortie', tests.uid('bob')),
  '%permission denied%', 'visiteur non connecté : aucune participation'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Retrait : « Je ne viens plus »
-- -----------------------------------------------------------------------------
select tests.login('bob');
select tests.affects(
  format('delete from public.post_participants where post_id = %L', :'p_sortie'),
  1, 'bob retire sa participation'
);
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 1,
  'compteur : -1 quand bob ne vient plus'
);
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'bob peut revenir'
);
select tests.logout();

-- Plus ami : bob ne voit plus la sortie « friends » mais garde la main sur sa participation.
delete from public.friendships
where requester_id = tests.uid('alice') and addressee_id = tests.uid('bob');
select tests.login('bob');
select tests.rows(
  format('select 1 from public.posts where id = %L', :'p_amis'),
  0, 'bob ne voit plus la sortie « friends » d''alice'
);
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L and user_id = auth.uid()', :'p_amis'),
  1, 'bob voit toujours sa propre participation'
);
select tests.affects(
  format('delete from public.post_participants where post_id = %L', :'p_amis'),
  1, 'bob peut retirer une participation à une sortie qu''il ne voit plus'
);
select tests.logout();
select tests.is(
  (select participant_count from public.posts where id = :'p_amis'), 0,
  'compteur de la sortie « friends » revenu à 0'
);

-- -----------------------------------------------------------------------------
-- Blocages
-- -----------------------------------------------------------------------------
-- eve vient aussi ; carol bloque eve : elles ne se voient plus dans la liste.
select tests.login('eve');
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'eve vient à la sortie'
);
select tests.logout();
select tests.login('carol');
select public.block_user(tests.uid('eve'));
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L and user_id = %L', :'p_sortie', tests.uid('eve')),
  0, 'carol ne voit pas eve (qu''elle a bloquée) parmi les participants'
);
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L', :'p_sortie'),
  2, 'carol voit les autres participants (bob et elle-même)'
);
select tests.logout();
select tests.login('eve');
select tests.rows(
  format('select 1 from public.post_participants where post_id = %L and user_id = %L', :'p_sortie', tests.uid('carol')),
  0, 'eve ne voit pas carol (qui l''a bloquée) parmi les participants'
);
select tests.logout();
select tests.login('alice');
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 3,
  'compteur : bob, carol et eve (un blocage entre participants ne retire personne)'
);
select tests.logout();

-- fred organise aussi une sortie, alice y va. Puis alice bloque bob, et fred bloque alice.
select tests.login('fred');
insert into public.posts (body, category) values ('Foot au parc dimanche', 'sortie')
  returning id as p_fred \gset
select tests.logout();
select tests.login('alice');
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_fred'),
  'alice vient à la sortie de fred'
);
select public.block_user(tests.uid('bob'));
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 2,
  'bloquer un participant le retire de mes sorties (compteur à jour)'
);
select tests.logout();
select tests.login('bob');
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  '%row-level security%', 'un membre bloqué par l''auteur ne peut pas revenir'
);
select tests.rows(
  format('select 1 from public.post_participants where user_id = auth.uid() and post_id = %L', :'p_sortie'),
  0, 'la participation de bob a disparu'
);
select tests.logout();
select tests.login('fred');
select public.block_user(tests.uid('alice'));
select tests.logout();
select tests.is(
  (select count(*) from public.post_participants where post_id = :'p_fred' and user_id = tests.uid('alice')), 0::bigint,
  'être bloqué par l''auteur retire ma participation à ses sorties'
);
select tests.is(
  (select participant_count from public.posts where id = :'p_fred'), 0,
  'compteur de la sortie de fred revenu à 0'
);

-- -----------------------------------------------------------------------------
-- Changement de catégorie : plus une sortie, plus de participants
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.affects(
  format($q$update public.posts set category = 'discut' where id = %L$q$, :'p_sortie'),
  1, 'l''auteur change la catégorie de sa sortie'
);
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 0,
  'compteur remis à 0 quand le post n''est plus une sortie'
);
select tests.logout();
select tests.is(
  (select count(*) from public.post_participants where post_id = :'p_sortie'), 0::bigint,
  'participants retirés quand le post n''est plus une sortie'
);
select tests.login('alice');
update public.posts set category = 'sortie' where id = :'p_sortie';
update public.posts set body = 'Ciné samedi 21 h finalement' where id = :'p_sortie';
select tests.logout();
select tests.login('eve');
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'redevenue une sortie : on peut de nouveau dire « Je viens »'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Limites anti-spam : 20 par minute, 100 par jour
-- -----------------------------------------------------------------------------
select tests.reset_rate_limits();
insert into private.rate_limit_events (user_id, action, created_at)
select tests.uid('carol'), 'participation', now() - interval '10 seconds' from generate_series(1, 20);
select tests.login('carol');
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'rate_limited', '21e « Je viens » dans la minute refusé (rate_limited)'
);
select tests.logout();
update private.rate_limit_events set created_at = now() - interval '2 hours'
where user_id = tests.uid('carol') and action = 'participation';
insert into private.rate_limit_events (user_id, action, created_at)
select tests.uid('carol'), 'participation', now() - interval '3 hours' from generate_series(1, 80);
select tests.login('carol');
select tests.throws(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'rate_limited', '101e « Je viens » de la journée refusé'
);
select tests.logout();
select tests.reset_rate_limits();

-- -----------------------------------------------------------------------------
-- Export RGPD et cascades
-- -----------------------------------------------------------------------------
select tests.login('carol');
select tests.lives(
  format('insert into public.post_participants (post_id) values (%L)', :'p_sortie'),
  'carol revient à la sortie'
);
select public.export_my_data() as carol_export \gset
select tests.is(
  jsonb_array_length(:'carol_export'::jsonb -> 'post_participations'), 1,
  'export : participations aux sorties incluses'
);
select tests.is(
  :'carol_export'::jsonb -> 'post_participations' -> 0 ->> 'post_id', :'p_sortie'::text,
  'export : la participation désigne la bonne sortie'
);
select tests.logout();
select tests.login('eve');
select public.export_my_data() as eve_export \gset
select tests.is(
  jsonb_array_length(:'eve_export'::jsonb -> 'post_participations'), 1,
  'export d''eve : ses propres participations seulement'
);
select tests.logout();

-- Suppression du compte de carol : participation supprimée, compteur à jour.
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 2,
  'compteur avant suppression du compte de carol : eve et carol'
);
delete from auth.users where id = tests.uid('carol');
select tests.is(
  (select count(*) from public.post_participants where user_id = tests.uid('carol')), 0::bigint,
  'suppression du compte : participations supprimées (cascade)'
);
select tests.is(
  (select participant_count from public.posts where id = :'p_sortie'), 1,
  'suppression du compte : compteur à jour'
);
-- Suppression de la sortie : participations supprimées.
select tests.login('alice');
select tests.affects(format('delete from public.posts where id = %L', :'p_sortie'), 1, 'alice supprime sa sortie');
select tests.logout();
select tests.is(
  (select count(*) from public.post_participants where post_id = :'p_sortie'), 0::bigint,
  'suppression de la sortie : participations supprimées (cascade)'
);

-- =============================================================================
-- 2. « Coups de pouce » : profiles.help_topics
-- =============================================================================
select tests.login('bob');
select tests.is(
  (select help_topics from public.profiles where id = auth.uid()), '{}'::text[],
  'help_topics : vide par défaut'
);
select tests.affects(
  $q$update public.profiles set help_topics = array['entretien', 'cv', 'cv'] where id = auth.uid()$q$,
  1, 'un membre choisit ses sujets d''aide'
);
select tests.is(
  (select help_topics from public.profiles where id = auth.uid()), array['cv', 'entretien']::text[],
  'help_topics : doublons retirés, ordre stable'
);
select tests.throws(
  $q$update public.profiles set help_topics = array['cv', 'astrologie'] where id = auth.uid()$q$,
  '%profiles_help_topics_valid%', 'sujet hors de la liste fermée refusé'
);
-- Aucun texte libre possible : même un terme du filtre de contenu est refusé par la liste fermée.
select tests.throws(
  $q$update public.profiles set help_topics = array['heil hitler'] where id = auth.uid()$q$,
  '%profiles_help_topics_valid%', 'aucun texte libre dans help_topics (liste fermée)'
);
select tests.throws(
  $q$update public.profiles set help_topics = array['cv', 'lettre', 'entretien', 'demarches', 'informatique', 'permis'] where id = auth.uid()$q$,
  '%profiles_help_topics_valid%', '6 sujets refusés (5 au plus)'
);
select tests.lives(
  $q$update public.profiles set help_topics = array['cv', 'lettre', 'entretien', 'demarches', 'informatique', 'cv'] where id = auth.uid()$q$,
  '5 sujets distincts acceptés (même avec un doublon)'
);
select tests.throws(
  $q$update public.profiles set help_topics = array['cv', null] where id = auth.uid()$q$,
  '%profiles_help_topics_valid%', 'élément nul refusé'
);
select tests.lives(
  $q$update public.profiles set help_topics = null where id = auth.uid()$q$,
  'help_topics nul accepté comme « aucun sujet »'
);
select tests.is(
  (select help_topics from public.profiles where id = auth.uid()), '{}'::text[],
  'help_topics nul : remplacé par la liste vide'
);
select tests.affects(
  format($q$update public.profiles set help_topics = array['permis'] where id = %L$q$, tests.uid('alice')),
  0, 'impossible de modifier les sujets d''un autre membre'
);
update public.profiles set help_topics = array['cv', 'entretien'] where id = auth.uid();
select tests.logout();

select tests.is(
  (select help_topics from public.profiles where id = tests.uid('alice')), '{}'::text[],
  'les sujets d''alice sont inchangés'
);

-- Suspendu : ne modifie plus son profil (politique existante).
select tests.login('dave');
select tests.affects(
  $q$update public.profiles set help_topics = array['cv'] where id = auth.uid()$q$,
  0, 'un compte suspendu ne peut pas changer ses sujets d''aide'
);
select tests.logout();

-- Droits de colonnes
select tests.ok(
  has_column_privilege('authenticated', 'public.profiles', 'help_topics', 'SELECT')
  and has_column_privilege('authenticated', 'public.profiles', 'help_topics', 'UPDATE'),
  'help_topics : lisible et modifiable (par soi, RLS) par les membres'
);
select tests.ok(
  not has_column_privilege('authenticated', 'public.posts', 'participant_count', 'INSERT')
  and not has_column_privilege('authenticated', 'public.posts', 'participant_count', 'UPDATE'),
  'participant_count : ni insérable ni modifiable par les membres'
);
select tests.ok(
  not has_column_privilege('authenticated', 'public.post_participants', 'created_at', 'INSERT')
  and not has_column_privilege('authenticated', 'public.post_participants', 'post_id', 'UPDATE'),
  'post_participants : created_at non insérable, aucune modification'
);
select tests.ok(
  not has_column_privilege('anon', 'public.profiles', 'help_topics', 'SELECT')
  and not has_table_privilege('anon', 'public.post_participants', 'SELECT'),
  'anon : aucun accès aux sujets d''aide ni aux participants'
);
select tests.ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'profiles' and indexname = 'profiles_help_topics_idx'
      and indexdef ilike '%using gin%'
  ),
  'index GIN pour la recherche par sujet'
);

-- -----------------------------------------------------------------------------
-- Recherche « Qui peut m'aider ? » (requête du site et de l'appli)
-- -----------------------------------------------------------------------------
select tests.login('eve');
update public.profiles set help_topics = array['cv'], city = 'Paris' where id = auth.uid();
select tests.logout();
select tests.login('fred');
update public.profiles set help_topics = array['cv', 'permis'] where id = auth.uid();
select tests.logout();

-- alice : a bloqué bob, a été bloquée par fred → seule eve apparaît.
select tests.login('alice');
select tests.rows(
  $q$select 1 from public.profiles
     where help_topics @> array['cv'] and onboarded_at is not null and id <> auth.uid()$q$,
  1, 'recherche par sujet : les membres bloqués (dans un sens ou l''autre) n''apparaissent pas'
);
select tests.logout();
select tests.login('dave');
select tests.rows(
  $q$select 1 from public.profiles
     where help_topics @> array['cv'] and onboarded_at is not null and id <> auth.uid()$q$,
  3, 'recherche par sujet : bob, eve et fred'
);
select tests.rows(
  $q$select 1 from public.profiles
     where help_topics @> array['cv'] and onboarded_at is not null and id <> auth.uid() and city ilike 'paris%'$q$,
  1, 'recherche par sujet filtrée par ville'
);
select tests.rows(
  $q$select 1 from public.profiles
     where help_topics @> array['langues'] and onboarded_at is not null and id <> auth.uid()$q$,
  0, 'recherche par sujet : aucun résultat pour un sujet que personne ne propose'
);
select public.export_my_data() as dave_export \gset
select tests.ok(
  (:'dave_export'::jsonb -> 'profile') ? 'help_topics',
  'export : les sujets d''aide figurent dans le profil exporté'
);
select tests.logout();

rollback;
