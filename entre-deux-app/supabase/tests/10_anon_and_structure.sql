-- =============================================================================
-- Scénario 10 : aucune lecture sans connexion + garde-fous structurels
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('newbie', false);

-- Contenu publié par alice + un fichier (simulé) dans Storage.
select tests.login('alice');
insert into public.posts (body, category) values ('Bienvenue sur Entre-Deux', 'tip');
insert into public.job_offers (contract, title, city, company, description) values ('cdi', 'Vendeur·se', 'Lyon', 'Entreprise test', 'Description de l''offre');
insert into storage.objects (bucket_id, name, owner, owner_id)
values ('avatars', tests.uid('alice') || '/' || gen_random_uuid() || '.jpg', tests.uid('alice'), tests.uid('alice'));
select tests.logout();

-- -----------------------------------------------------------------------------
-- Structure (vérifiée en superutilisateur)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select c.oid, c.relname
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
    order by c.relname
  loop
    perform tests.ok(
      (select relrowsecurity from pg_class where oid = r.oid),
      format('RLS activée sur public.%s', r.relname)
    );
    -- Sans politique, une table est réservée au service_role : aucun droit pour les membres.
    perform tests.ok(
      exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = r.relname)
      or (
        not has_table_privilege('authenticated', r.oid, 'select,insert,update,delete,truncate,references,trigger')
        and not has_any_column_privilege('authenticated', r.oid, 'select,insert,update,references')
      ),
      format('au moins une politique sur public.%s (ou table réservée au service_role)', r.relname)
    );
    perform tests.ok(
      not has_table_privilege('anon', r.oid, 'select,insert,update,delete,truncate,references,trigger')
      and not has_any_column_privilege('anon', r.oid, 'select,insert,update,references'),
      format('anon : aucun privilège sur public.%s', r.relname)
    );
  end loop;

  for r in
    select p.oid, p.proname, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') as config
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
    order by p.proname
  loop
    perform tests.ok(
      not has_function_privilege('anon', r.oid, 'execute'),
      format('anon ne peut pas exécuter public.%s()', r.proname)
    );
    perform tests.ok(
      r.config like '%search_path=""%',
      format('public.%s() fixe search_path = ''''', r.proname)
    );
    perform tests.ok(
      r.prosecdef or r.proname = 'feed_page',
      format('public.%s() est security definer (sauf feed_page, invoker)', r.proname)
    );
  end loop;

  for r in
    select p.oid, p.proname
    from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.prosecdef
    order by p.proname
  loop
    perform tests.ok(
      (select coalesce(array_to_string(proconfig, ','), '') like '%search_path=""%' from pg_proc where oid = r.oid),
      format('private.%s() fixe search_path = ''''', r.proname)
    );
  end loop;

  perform tests.ok(not has_schema_privilege('authenticated', 'private', 'usage'),
    'le schéma private est inaccessible aux membres');
  perform tests.ok(not has_schema_privilege('anon', 'private', 'usage'),
    'le schéma private est inaccessible à anon');

  perform tests.is(
    (select count(*) from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public'
       and tablename in ('messages', 'notifications')),
    2::bigint,
    'messages et notifications sont publiées pour Realtime'
  );
  perform tests.is(
    (select count(*) from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public'
       and tablename not in ('messages', 'notifications')),
    0::bigint,
    'aucune autre table publiée (les DELETE Realtime ne passent pas par la RLS)'
  );

  perform tests.ok(
    (select username ~ '^u_[0-9a-f]{12}$' and onboarded_at is null and terms_accepted_at is null
            and display_name = 'Newbie'
     from public.profiles where id = tests.uid('newbie')),
    'inscription : profil créé par trigger (pseudo provisoire, onboarding à faire)'
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- anon : rien n'est lisible, aucune RPC n'est appelable
-- -----------------------------------------------------------------------------
select tests.login_anon();
do $$
declare
  r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    perform tests.throws(
      format('select * from public.%I', r.tablename),
      '%permission denied%',
      format('anon ne lit pas public.%s', r.tablename)
    );
  end loop;
  perform tests.throws('select * from public.feed_page()', '%permission denied%', 'anon ne peut pas appeler feed_page');
  perform tests.throws('select public.export_my_data()', '%permission denied%', 'anon ne peut pas appeler export_my_data');
  perform tests.throws(
    format('select public.get_or_create_dm(%L)', tests.uid('alice')),
    '%permission denied%', 'anon ne peut pas appeler get_or_create_dm'
  );
  perform tests.throws(
    format('select public.are_friends(%L, %L)', tests.uid('alice'), tests.uid('newbie')),
    '%permission denied%', 'anon ne peut pas appeler are_friends'
  );
  perform tests.throws(
    format('insert into public.posts (author_id, body, category) values (%L, %L, %L)', tests.uid('alice'), 'spam', 'tip'),
    '%permission denied%', 'anon ne peut pas publier'
  );
  perform tests.rows('select 1 from storage.objects', 0, 'anon ne voit aucun fichier Storage');
  perform tests.throws(
    format(
      'insert into storage.objects (bucket_id, name) values (%L, %L)',
      'avatars', tests.uid('alice') || '/' || gen_random_uuid() || '.jpg'
    ),
    '%row-level security%', 'anon ne peut rien envoyer dans Storage'
  );
end;
$$;
select tests.logout();

-- -----------------------------------------------------------------------------
-- Compte non onboardé : invisible des autres, ne peut pas participer
-- -----------------------------------------------------------------------------
select tests.login('newbie');
do $$
begin
  perform tests.rows(
    format('select 1 from public.profiles where id = %L', tests.uid('newbie')),
    1, 'un compte non onboardé voit son propre profil'
  );
  perform tests.rows('select 1 from public.posts', 1, 'un compte connecté non onboardé peut lire les posts publics');
  perform tests.throws(
    $q$insert into public.posts (body, category) values ('coucou', 'tip')$q$,
    '%row-level security%', 'un compte non onboardé ne peut pas publier (CGU non acceptées)'
  );
  perform tests.throws(
    format('insert into public.friendships (addressee_id) values (%L)', tests.uid('alice')),
    '%row-level security%', 'un compte non onboardé ne peut pas envoyer de demande d''ami'
  );
  perform tests.throws(
    $q$select public.create_community('mon-groupe', 'Mon groupe')$q$,
    'not_onboarded', 'un compte non onboardé ne peut pas créer de communauté'
  );
  perform tests.is(public.username_available('alice'), false, 'username_available : pseudo déjà pris');
  perform tests.is(public.username_available('nouvelle_recrue'), true, 'username_available : pseudo libre');
  perform tests.is(public.username_available('Pas Valide!'), false, 'username_available : format invalide');
  perform tests.throws(
    $q$select private.rate_limit_record('post')$q$,
    '%permission denied%', 'les fonctions internes (schéma private) ne sont pas appelables'
  );
  perform tests.throws(
    $q$select * from private.rate_limit_events$q$,
    '%permission denied%', 'le journal des limites de débit n''est pas lisible'
  );
end;
$$;
select tests.logout();

select tests.login('alice');
do $$
begin
  perform tests.rows(
    format('select 1 from public.profiles where id = %L', tests.uid('newbie')),
    0, 'un profil non onboardé est invisible des autres membres'
  );
  perform tests.throws('select * from public.reports', '%permission denied%', 'reports illisible par un membre');
  perform tests.is(
    public.are_friends(tests.uid('newbie'), gen_random_uuid()), null::boolean,
    'are_friends ne répond pas sur des tiers (pas de fuite du graphe social)'
  );
  perform tests.is(
    public.is_blocked_between(tests.uid('newbie'), gen_random_uuid()), null::boolean,
    'is_blocked_between ne répond pas sur des tiers'
  );
end;
$$;
select tests.logout();

rollback;
