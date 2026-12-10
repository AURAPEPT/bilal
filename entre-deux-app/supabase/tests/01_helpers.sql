-- =============================================================================
-- Aides pour les tests (appliquées après les migrations, base de test uniquement).
--
--   tests.create_user(nom [, onboardé]) : crée auth.users (+ profil par trigger) ;
--   tests.uid(nom)                      : uuid d'un utilisateur de test ;
--   tests.login(nom)                    : agit comme PostgREST pour ce membre
--                                         (role authenticated + request.jwt.claims) ;
--   tests.login_anon() / tests.login_service() / tests.logout() ;
--   tests.make_moderator(nom)           : ajoute un modérateur (superutilisateur) ;
--   tests.verify_media(bucket, chemin)  : crée le fichier dans storage.objects s'il manque
--                                         et l'inscrit au registre des médias vérifiés
--                                         (comme le fait le serveur après vérification) ;
--   tests.ok / tests.is / tests.throws / tests.lives / tests.rows / tests.affects :
--     assertions ; un échec lève une exception (« ÉCHEC : … ») qui arrête tout.
-- Chaque assertion réussie affiche « ok - <description> ».
-- =============================================================================

\set ON_ERROR_STOP on
set client_min_messages = warning;

create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

create table if not exists tests.users (
  name text primary key,
  id uuid not null unique
);
grant select on tests.users to anon, authenticated, service_role;

create or replace function tests.uid(p_name text)
returns uuid
language plpgsql
stable
as $$
declare
  v_id uuid;
begin
  select u.id into v_id from tests.users u where u.name = p_name;
  if v_id is null then
    raise exception 'ÉCHEC : utilisateur de test inconnu : %', p_name;
  end if;
  return v_id;
end;
$$;

create or replace function tests.create_user(p_name text, p_onboard boolean default true)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, raw_user_meta_data, created_at)
  values (v_id, p_name || '@example.test', jsonb_build_object('full_name', initcap(p_name)), now());
  insert into tests.users (name, id) values (p_name, v_id);
  if p_onboard then
    update public.profiles
    set username = lower(p_name),
        display_name = initcap(p_name),
        city = 'Lyon',
        job_search = 'Alternance',
        terms_accepted_at = now(),
        age_attested_at = now(),
        onboarded_at = now()
    where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function tests.login(p_name text)
returns void
language plpgsql
as $$
declare
  v_id uuid := tests.uid(p_name);
begin
  perform set_config('role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated', 'aud', 'authenticated')::text,
    true
  );
end;
$$;

create or replace function tests.login_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
end;
$$;

create or replace function tests.login_service()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end;
$$;

create or replace function tests.logout()
returns void
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end;
$$;

-- Donne le rôle de modérateur (à appeler en superutilisateur, comme le service_role).
create or replace function tests.make_moderator(p_name text)
returns void
language plpgsql
as $$
begin
  insert into public.moderators (user_id) values (tests.uid(p_name));
end;
$$;

-- Vide le journal des limites de débit (à appeler en superutilisateur).
create or replace function tests.reset_rate_limits()
returns void
language plpgsql
as $$
begin
  delete from private.rate_limit_events;
end;
$$;

-- Inscrit un fichier au registre des médias vérifiés (private.verified_media), comme le
-- serveur après lecture de son contenu (src/lib/media/verify.ts). Crée la ligne
-- storage.objects si elle manque. Type et MIME déduits de l'extension. Utilisable
-- connecté comme membre (security definer). Renvoie le chemin.
create or replace function tests.verify_media(p_bucket text, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ext text := lower(substring(p_name from '\.([a-z0-9]+)$'));
  v_owner uuid := split_part(p_name, '/', 1)::uuid;
  v_kind public.media_kind;
  v_mime text;
  v_id uuid;
  v_version text;
begin
  v_kind := case when v_ext in ('mp4', 'webm', 'mov') then 'video' else 'image' end::public.media_kind;
  v_mime := case v_ext
    when 'jpg' then 'image/jpeg' when 'jpeg' then 'image/jpeg' when 'png' then 'image/png'
    when 'webp' then 'image/webp' when 'gif' then 'image/gif' when 'mp4' then 'video/mp4'
    when 'webm' then 'video/webm' when 'mov' then 'video/quicktime' else 'application/octet-stream'
  end;
  select o.id, o.version into v_id, v_version
  from storage.objects o where o.bucket_id = p_bucket and o.name = p_name;
  if v_id is null then
    v_id := gen_random_uuid();
    v_version := gen_random_uuid()::text;
    insert into storage.objects (id, bucket_id, name, owner, owner_id, version, metadata)
    values (v_id, p_bucket, p_name, v_owner, v_owner::text, v_version, jsonb_build_object('mimetype', v_mime));
  end if;
  insert into private.verified_media (bucket_id, name, owner_id, kind, mime, object_id, object_version)
  values (p_bucket, p_name, v_owner, v_kind, v_mime, v_id, v_version)
  on conflict (bucket_id, name) do update
    set kind = excluded.kind, mime = excluded.mime, object_id = excluded.object_id,
        object_version = excluded.object_version, verified_at = now();
  return p_name;
end;
$$;

create or replace function tests.ok(p_condition boolean, p_description text)
returns void
language plpgsql
as $$
begin
  if p_condition is distinct from true then
    raise exception 'ÉCHEC : %', p_description;
  end if;
  raise notice 'ok - %', p_description;
end;
$$;

create or replace function tests.is(p_actual anyelement, p_expected anyelement, p_description text)
returns void
language plpgsql
as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'ÉCHEC : % (obtenu : %, attendu : %)', p_description, p_actual, p_expected;
  end if;
  raise notice 'ok - %', p_description;
end;
$$;

-- Nombre de lignes renvoyées par une requête (exécutée avec le rôle courant).
create or replace function tests.count(p_sql text)
returns bigint
language plpgsql
as $$
declare
  v_count bigint;
begin
  execute 'select count(*) from (' || p_sql || ') as q' into v_count;
  return v_count;
end;
$$;

create or replace function tests.rows(p_sql text, p_expected bigint, p_description text)
returns void
language plpgsql
as $$
declare
  v_count bigint;
begin
  begin
    v_count := tests.count(p_sql);
  exception when others then
    raise exception 'ÉCHEC : % — erreur inattendue : % (%)', p_description, sqlerrm, sqlstate;
  end;
  if v_count is distinct from p_expected then
    raise exception 'ÉCHEC : % (lignes obtenues : %, attendues : %)', p_description, v_count, p_expected;
  end if;
  raise notice 'ok - %', p_description;
end;
$$;

-- La requête doit échouer avec un message correspondant au motif (ILIKE).
create or replace function tests.throws(p_sql text, p_pattern text, p_description text)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike p_pattern then
      raise notice 'ok - %', p_description;
      return;
    end if;
    raise exception 'ÉCHEC : % — erreur inattendue : « % » (%), attendu : %',
      p_description, sqlerrm, sqlstate, p_pattern;
  end;
  raise exception 'ÉCHEC : % — aucune erreur levée (attendu : %)', p_description, p_pattern;
end;
$$;

-- La requête doit réussir.
create or replace function tests.lives(p_sql text, p_description text)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise exception 'ÉCHEC : % — erreur : « % » (%)', p_description, sqlerrm, sqlstate;
  end;
  raise notice 'ok - %', p_description;
end;
$$;

-- La requête (UPDATE/DELETE/INSERT) doit affecter exactement p_expected lignes.
create or replace function tests.affects(p_sql text, p_expected bigint, p_description text)
returns void
language plpgsql
as $$
declare
  v_count bigint;
begin
  begin
    execute p_sql;
    get diagnostics v_count = row_count;
  exception when others then
    raise exception 'ÉCHEC : % — erreur : « % » (%)', p_description, sqlerrm, sqlstate;
  end;
  if v_count is distinct from p_expected then
    raise exception 'ÉCHEC : % (lignes affectées : %, attendues : %)', p_description, v_count, p_expected;
  end if;
  raise notice 'ok - %', p_description;
end;
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
