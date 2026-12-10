-- =============================================================================
-- Scénario 80 : signalements (bases) et limites de débit
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');
select tests.create_user('erin');

insert into public.friendships (requester_id, addressee_id, status, responded_at)
values
  (tests.uid('alice'), tests.uid('bob'), 'accepted', now()),
  (tests.uid('carol'), tests.uid('dave'), 'accepted', now()),
  (tests.uid('carol'), tests.uid('erin'), 'accepted', now());

select tests.login('bob');
insert into public.posts (body, category) values ('Post de bob', 'discut') returning id as p_bob \gset
select tests.logout();

-- -----------------------------------------------------------------------------
-- Signalements (le détail de la modération est testé dans 85_moderation.sql)
-- -----------------------------------------------------------------------------
select tests.login('alice');
-- Comme PostgREST avec « Prefer: return=minimal » (insert sans .select()).
select tests.lives(
  format($q$with s as (
    insert into public.reports (target_type, target_id, reason, details)
    values ('post', %L, 'arnaque', 'Demande de l''argent pour un faux emploi')
    returning 1
  ) select count(*) from s$q$, :'p_bob'),
  'un membre peut signaler un post'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('post', %L, 'spam')$q$, :'p_bob'),
  '%reports_once_per_target%', 'un seul signalement par personne et par contenu'
);
select tests.lives(
  format($q$insert into public.reports (target_type, target_id, reason) values ('profile', %L, 'spam') returning id, status$q$, tests.uid('bob')),
  'insert ... returning (colonnes listées) : le signaleur relit son signalement'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('profile', %L, 'spam') returning *$q$, tests.uid('carol')),
  '%permission denied%', 'returning * impossible (resolved_by est réservé au service_role)'
);
select tests.throws(
  format($q$insert into public.reports (reporter_id, target_type, target_id, reason) values (%L, 'profile', %L, 'spam')$q$,
         tests.uid('bob'), tests.uid('carol')),
  '%row-level security%', 'impossible de signaler au nom de quelqu''un d''autre'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason, status) values ('profile', %L, 'spam', 'actioned')$q$, tests.uid('carol')),
  '%permission denied%', 'impossible de fixer le statut d''un signalement'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason, details) values ('profile', %L, 'autre', %L)$q$,
         tests.uid('carol'), repeat('a', 501)),
  '%reports_details_length%', 'détails de plus de 500 caractères refusés'
);
select tests.is((select count(*) from public.reports), 2::bigint, 'le signaleur lit ses propres signalements');
select tests.throws('select * from public.reports', '%permission denied%', 'select * impossible sur reports (colonnes à lister)');
select tests.throws($q$update public.reports set status = 'dismissed'$q$, '%permission denied%', 'modification des signalements interdite');
select tests.throws('delete from public.reports', '%permission denied%', 'suppression des signalements interdite');
select tests.logout();

select tests.login('bob');
select tests.is((select count(*) from public.reports), 0::bigint, 'la personne signalée ne voit pas les signalements la visant');
select tests.logout();

select tests.login_service();
select tests.is((select count(*) from public.reports), 2::bigint, 'service_role lit tous les signalements');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Limites de débit
-- -----------------------------------------------------------------------------
select tests.reset_rate_limits();

-- Posts : 5 par minute, 50 par jour ; supprimer ne rend pas de quota.
select tests.login('alice');
do $$
begin
  for i in 1..5 loop
    insert into public.posts (body, category) values ('post ' || i, 'tip');
  end loop;
end;
$$;
select tests.throws(
  $q$insert into public.posts (body, category) values ('6e post', 'tip')$q$,
  'rate_limited', 'posts : 6e post dans la minute refusé (rate_limited)'
);
delete from public.posts where author_id = auth.uid();
select tests.throws(
  $q$insert into public.posts (body, category) values ('après suppression', 'tip')$q$,
  'rate_limited', 'posts : supprimer ses posts ne rend pas de quota'
);
select tests.logout();

select tests.login('bob');
select tests.lives(
  $q$insert into public.posts (body, category) values ('bob publie', 'tip')$q$,
  'les limites sont individuelles (bob peut publier)'
);
select tests.logout();

-- Une minute plus tard (simulé) : alice peut republier…
update private.rate_limit_events set created_at = created_at - interval '2 minutes'
where user_id = tests.uid('alice') and action = 'post';
select tests.login('alice');
select tests.lives($q$insert into public.posts (body, category) values ('2 minutes plus tard', 'tip')$q$, 'posts : quota par minute rétabli');
select tests.logout();
-- … mais pas au-delà de 50 dans la journée.
insert into private.rate_limit_events (user_id, action, created_at)
select tests.uid('alice'), 'post', now() - interval '3 hours' from generate_series(1, 44);
select tests.login('alice');
select tests.throws(
  $q$insert into public.posts (body, category) values ('51e post du jour', 'tip')$q$,
  'rate_limited', 'posts : 51e post de la journée refusé'
);
select tests.logout();

-- Commentaires : 20 par minute.
select tests.login('alice');
do $$
begin
  for i in 1..20 loop
    insert into public.comments (post_id, body)
    select id, 'commentaire ' || i from public.posts where author_id = tests.uid('bob') and body = 'Post de bob';
  end loop;
end;
$$;
select tests.throws(
  format('insert into public.comments (post_id, body) values (%L, %L)', :'p_bob', '21e'),
  'rate_limited', 'commentaires : 21e dans la minute refusé'
);
select tests.logout();

-- Messages : 30 par minute.
select tests.login('alice');
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
do $$
declare
  v_dm uuid := public.get_or_create_dm(tests.uid('bob'));
begin
  for i in 1..30 loop
    insert into public.messages (conversation_id, body) values (v_dm, 'message ' || i);
  end loop;
end;
$$;
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', '31e'),
  'rate_limited', 'messages : 31e dans la minute refusé'
);
select tests.logout();

-- Offres : 10 par jour.
select tests.login('alice');
do $$
begin
  for i in 1..10 loop
    insert into public.job_offers (contract, title, company, city, description) values ('cdd', 'Offre ' || i, 'Entreprise test', 'Lyon', 'Description de l''offre');
  end loop;
end;
$$;
select tests.throws(
  $q$insert into public.job_offers (contract, title, company, city, description) values ('cdd', 'Offre 11', 'Entreprise test', 'Lyon', 'Description de l''offre')$q$,
  'rate_limited', 'offres : 11e de la journée refusée'
);
select tests.logout();

-- Communautés : 3 par jour.
select tests.login('alice');
select public.create_community('commu-un', 'Commu 1');
select public.create_community('commu-deux', 'Commu 2');
select public.create_community('commu-trois', 'Commu 3');
select tests.throws(
  $q$select public.create_community('commu-quatre', 'Commu 4')$q$,
  'rate_limited', 'communautés : 4e de la journée refusée'
);
select tests.logout();

-- Quotas pré-remplis (simulés) pour les autres actions.
insert into private.rate_limit_events (user_id, action, created_at)
select tests.uid('carol'), a.action, now() - interval '10 seconds'
from (values ('friend_request', 30), ('report', 20), ('like', 60), ('community_join', 30), ('group_chat', 20)) as a(action, n),
     generate_series(1, a.n);
select tests.login('carol');
select tests.throws(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('alice')),
  'rate_limited', 'demandes d''ami : 31e dans l''heure refusée'
);
select tests.throws(
  format($q$insert into public.reports (target_type, target_id, reason) values ('post', %L, 'spam')$q$, :'p_bob'),
  'rate_limited', 'signalements : 21e de la journée refusé'
);
select tests.throws(
  format('insert into public.post_likes (post_id) values (%L)', :'p_bob'),
  'rate_limited', 'likes : 61e dans la minute refusé'
);
select tests.throws(
  (select format('select public.join_community(%L)', id) from public.communities where slug = 'commu-un'),
  'rate_limited', 'adhésions : 31e dans l''heure refusée'
);
select tests.throws(
  format('select public.create_group_chat(%L, array[%L, %L]::uuid[])', 'Groupe', tests.uid('dave'), tests.uid('erin')),
  'rate_limited', 'groupes de discussion : 21e de la journée refusé'
);
select tests.logout();

-- Les fenêtres glissantes expirent : une demande d'ami 2 heures plus tard passe.
update private.rate_limit_events set created_at = created_at - interval '2 hours'
where user_id = tests.uid('carol') and action = 'friend_request';
select tests.login('carol');
select tests.lives(
  format('insert into public.friendships (addressee_id) values (%L)', tests.uid('alice')),
  'demandes d''ami : quota rétabli après la fenêtre d''une heure'
);
select tests.logout();

-- Le journal n'est ni lisible ni modifiable par les membres.
select tests.login('carol');
select tests.throws(
  'delete from private.rate_limit_events',
  '%permission denied%', 'impossible d''effacer son journal de limites'
);
select tests.logout();

rollback;
