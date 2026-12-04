-- =============================================================================
-- Scénario 35 : bons plans taff (offres) et « intéressé·e »
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');

select tests.login('alice');
insert into public.job_offers (contract, title, company, city, url, contact)
values ('alternance', 'Alternance vendeur·se', 'Boutique du coin', 'Lyon', 'https://exemple.fr/offre?id=42', 'recrutement@exemple.fr')
returning id as offer \gset
select tests.ok(
  (select expires_at > now() + interval '29 days' and expires_at <= now() + interval '30 days'
   from public.job_offers where id = :'offer'),
  'expires_at vaut +30 jours par défaut'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title, url) values ('cdi', 'Offre', 'http://exemple.fr')$q$,
  '%job_offers_url_https%', 'lien http:// refusé (https uniquement)'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title, url) values ('cdi', 'Offre', 'javascript:alert(1)')$q$,
  '%job_offers_url_https%', 'lien javascript: refusé'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title, url) values ('cdi', 'Offre', 'https://user@evil.example')$q$,
  '%job_offers_url_https%', 'lien avec identifiants (user@host) refusé'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title, expires_at) values ('cdi', 'Offre', now() + interval '91 days')$q$,
  '%job_offers_expiry_window%', 'expiration au-delà de 90 jours refusée'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title, expires_at) values ('cdi', 'Offre', now() - interval '1 day')$q$,
  '%job_offers_expiry_window%', 'expiration dans le passé refusée'
);
select tests.throws(
  format('insert into public.job_offers (contract, title) values (%L, %L)', 'cdi', repeat('a', 81)),
  '%job_offers_title_length%', 'titre de plus de 80 caractères refusé'
);
select tests.throws(
  $q$insert into public.job_offers (contract, title) values ('stage', 'Offre')$q$,
  '%invalid input value for enum%', 'type de contrat inconnu refusé'
);
select tests.throws(
  format('insert into public.job_offers (author_id, contract, title) values (%L, %L, %L)', tests.uid('bob'), 'cdi', 'Usurpation'),
  '%row-level security%', 'impossible de publier une offre au nom de quelqu''un d''autre'
);
select tests.throws(
  format('insert into public.offer_interests (offer_id) values (%L)', :'offer'),
  '%row-level security%', 'impossible de se déclarer intéressé·e par sa propre offre'
);
select tests.logout();

select tests.login('bob');
select tests.rows(format('select 1 from public.job_offers where id = %L', :'offer'), 1, 'les membres connectés voient les offres');
insert into public.offer_interests (offer_id) values (:'offer');
select tests.throws(
  format('insert into public.offer_interests (offer_id) values (%L)', :'offer'),
  '%duplicate key%', 'un seul « intéressé·e » par offre'
);
select tests.throws(
  format('insert into public.offer_interests (offer_id, user_id) values (%L, %L)', :'offer', tests.uid('carol')),
  '%row-level security%', 'impossible de déclarer l''intérêt de quelqu''un d''autre'
);
select tests.affects(
  format('update public.job_offers set title = %L where id = %L', 'Piraté', :'offer'),
  0, 'un tiers ne peut pas modifier l''offre'
);
select tests.affects(format('delete from public.job_offers where id = %L', :'offer'), 0, 'un tiers ne peut pas supprimer l''offre');
select tests.logout();

select tests.login('carol');
select tests.rows(
  format('select 1 from public.offer_interests where offer_id = %L', :'offer'),
  0, 'un tiers ne voit pas qui est intéressé·e'
);
select tests.logout();

select tests.login('alice');
select tests.is((select interest_count from public.job_offers where id = :'offer'), 1, 'interest_count incrémenté');
select tests.rows(
  format('select 1 from public.offer_interests where offer_id = %L and user_id = %L', :'offer', tests.uid('bob')),
  1, 'l''auteur de l''offre voit qui est intéressé·e'
);
select tests.rows(
  format($q$select 1 from public.notifications where type = 'offer_interest' and entity_id = %L and actor_id = %L$q$,
         :'offer', tests.uid('bob')),
  1, 'l''auteur est notifié de l''intérêt de bob'
);
select tests.throws(
  format('update public.job_offers set interest_count = 100 where id = %L', :'offer'),
  '%permission denied%', 'interest_count non modifiable'
);
select tests.throws(
  format('update public.job_offers set author_id = %L where id = %L', tests.uid('bob'), :'offer'),
  '%permission denied%', 'author_id d''une offre non modifiable'
);
select tests.affects(
  format('update public.job_offers set salary = %L where id = %L', '1 100 € net', :'offer'),
  1, 'l''auteur peut modifier son offre'
);
select tests.logout();

select tests.login('bob');
select tests.affects(
  format('delete from public.offer_interests where offer_id = %L', :'offer'),
  1, 'bob retire son intérêt'
);
select tests.logout();
select tests.login('alice');
select tests.is((select interest_count from public.job_offers where id = :'offer'), 0, 'interest_count décrémenté');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'offer_interest' and entity_id = %L$q$, :'offer'),
  0, 'la notification d''intérêt disparaît avec l''intérêt'
);
select tests.affects(format('delete from public.job_offers where id = %L', :'offer'), 1, 'l''auteur peut supprimer son offre');
select tests.logout();

rollback;
