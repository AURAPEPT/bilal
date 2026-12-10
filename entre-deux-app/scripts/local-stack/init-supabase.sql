-- =============================================================================
-- Pile locale Entre-Deux : initialisation « comme Supabase » d'un cluster vierge.
--
-- Reproduit ce que fait l'image supabase/postgres AVANT les migrations du projet :
--   migrations/db/init-scripts/00000000000000-initial-schema.sql
--   migrations/db/init-scripts/00000000000001-auth-schema.sql (rôle + schéma ;
--     les tables auth.* sont créées par les migrations du serveur Auth/GoTrue)
--   migrations/db/init-scripts/00000000000002-storage-schema.sql
--   migrations/db/init-scripts/00000000000003-post-setup.sql
-- et les migrations ultérieures de l'image qui touchent aux rôles et privilèges
-- (référencées en commentaire au fil du fichier).
--
-- Exécuté UNE fois par scripts/local-stack/up.sh, en tant que `supabase_admin`
-- (super-utilisateur créé par initdb). Les migrations du projet sont ensuite
-- appliquées en tant que `postgres`, qui — comme sur Supabase hébergé — n'est
-- PAS super-utilisateur : une migration qui aurait besoin de droits de
-- super-utilisateur échoue ici comme elle échouerait en production.
--
-- Non reproduit (sans effet sur le projet) : pgsodium/vault, pg_graphql, pg_net,
-- pg_cron, supautils, safeupdate, pgbouncer, rôles de réplication.
-- =============================================================================

\set ON_ERROR_STOP on
set client_min_messages = warning;

-- -----------------------------------------------------------------------------
-- Rôles
-- -----------------------------------------------------------------------------

-- `postgres` : rôle des migrations du projet et propriétaire de leurs objets.
-- Sur Supabase : NOSUPERUSER CREATEDB CREATEROLE LOGIN REPLICATION BYPASSRLS.
create role postgres with login nosuperuser createdb createrole replication bypassrls;

-- Rôles de l'API (00000000000000-initial-schema.sql).
create role anon nologin noinherit;
create role authenticated nologin noinherit;          -- membre connecté
create role service_role nologin noinherit bypassrls; -- clé service_role (serveur uniquement)

-- 20230529180330_alter_api_roles_for_inherit.sql
alter role anon inherit;
alter role authenticated inherit;
alter role service_role inherit;

-- PostgREST se connecte en `authenticator` puis fait SET ROLE selon le JWT.
create role authenticator with login noinherit;
grant anon, authenticated, service_role to authenticator;

-- Délais (00000000000000-initial-schema.sql, 20221028101028, 20231130133139).
alter role anon set statement_timeout = '3s';
alter role authenticated set statement_timeout = '8s';
alter role authenticator set statement_timeout = '8s';
alter role authenticator set lock_timeout = '8s';

-- Rôle du tableau de bord (00000000000003-post-setup.sql), cité dans les GRANT.
create role dashboard_user with nosuperuser createdb createrole replication;

-- Serveur Auth (GoTrue) et serveur Storage.
create role supabase_auth_admin with login noinherit createrole noreplication;
create role supabase_storage_admin with login noinherit createrole noreplication;

-- 20220609081115_grant-supabase-auth-admin-and-supabase-storage-admin-to-postgres.sql
-- (permet à `postgres` de poser des politiques sur storage.objects et un trigger sur auth.users)
grant supabase_auth_admin, supabase_storage_admin to postgres;
-- 20230201083204_grant_auth_roles_to_postgres.sql
grant anon, authenticated, service_role to postgres;
-- 20231013070755_grant_authenticator_to_supabase_storage_admin.sql
grant authenticator to supabase_storage_admin;

alter role supabase_admin set search_path to "$user", public, auth, extensions;
alter role postgres set search_path to "$user", public, extensions;

-- -----------------------------------------------------------------------------
-- Base de données : `postgres` en est propriétaire (crée schémas, publications…)
-- -----------------------------------------------------------------------------
alter database postgres owner to postgres;
grant all on database postgres to dashboard_user;
grant create on database postgres to supabase_auth_admin;
grant create on database postgres to supabase_storage_admin;

-- -----------------------------------------------------------------------------
-- Extensions (schéma dédié, exposé aux rôles de l'API)
-- -----------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pgcrypto with schema extensions;
-- pgjwt n'est pas empaqueté pour Ubuntu : non installé (déprécié, inutilisé ici).
grant usage on schema extensions to postgres, anon, authenticated, service_role;
grant all on schema extensions to dashboard_user;

-- -----------------------------------------------------------------------------
-- Schéma public : privilèges PAR DÉFAUT de Supabase.
-- Toute table, fonction ou séquence créée par `postgres` (les migrations) ou par
-- `supabase_admin` est accessible en ALL à anon / authenticated / service_role.
-- C'est ce qui rend la RLS (et les REVOKE des migrations) indispensables.
-- -----------------------------------------------------------------------------
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on schema public to postgres;

alter default privileges for role postgres in schema public grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to postgres, anon, authenticated, service_role;

alter default privileges for role supabase_admin in schema public grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role supabase_admin in schema public grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges for role supabase_admin in schema public grant all on sequences to postgres, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Schéma auth (propriétaire supabase_auth_admin). Les tables (users, sessions,
-- identities, flow_state…) et les fonctions auth.uid(), auth.role(),
-- auth.email(), auth.jwt() sont créées par les migrations du serveur Auth,
-- exécutées juste après ce fichier (`auth migrate`).
-- -----------------------------------------------------------------------------
create schema if not exists auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema auth to postgres, dashboard_user;
alter role supabase_auth_admin set search_path = auth;

-- 20211115181400_update-auth-permissions.sql : `postgres` (et le tableau de bord)
-- ont tous les droits sur les objets créés par le serveur Auth.
alter default privileges for role supabase_auth_admin in schema auth grant all on tables to postgres, dashboard_user;
alter default privileges for role supabase_auth_admin in schema auth grant all on sequences to postgres, dashboard_user;
alter default privileges for role supabase_auth_admin in schema auth grant all on routines to postgres, dashboard_user;

-- -----------------------------------------------------------------------------
-- Schéma storage (00000000000002-storage-schema.sql + colonnes ajoutées depuis
-- par les migrations de storage-api : public, file_size_limit,
-- allowed_mime_types, path_tokens, version, owner_id, user_metadata…)
-- -----------------------------------------------------------------------------
create schema if not exists storage authorization supabase_admin;
grant usage on schema storage to postgres, anon, authenticated, service_role;
alter default privileges in schema storage grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges in schema storage grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges in schema storage grant all on sequences to postgres, anon, authenticated, service_role;

create table storage.buckets (
  id text not null primary key,
  name text not null,
  owner uuid,                       -- déprécié au profit de owner_id
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  public boolean default false,
  avif_autodetection boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);
create unique index bname on storage.buckets using btree (name);
comment on column storage.buckets.owner is 'Field is deprecated, use owner_id instead';

create table storage.objects (
  id uuid not null default gen_random_uuid() primary key,
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,                       -- déprécié au profit de owner_id
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_accessed_at timestamptz default now(),
  metadata jsonb,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  version text,
  owner_id text,
  user_metadata jsonb
);
create unique index bucketid_objname on storage.objects using btree (bucket_id, name);
create index name_prefix_search on storage.objects (name text_pattern_ops);
create index idx_objects_bucket_id_name on storage.objects (bucket_id, name collate "C");
comment on column storage.objects.owner is 'Field is deprecated, use owner_id instead';

alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;

-- Table de suivi des migrations de storage-api (vide ici : le schéma ci-dessus
-- correspond déjà à leur résultat).
create table storage.migrations (
  id integer primary key,
  name varchar(100) unique not null,
  hash varchar(40) not null,
  executed_at timestamp default current_timestamp
);

create or replace function storage.foldername(name text)
returns text[]
language plpgsql
as $function$
declare
  _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end
$function$;

create or replace function storage.filename(name text)
returns text
language plpgsql
as $function$
declare
  _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[array_length(_parts, 1)];
end
$function$;

create or replace function storage.extension(name text)
returns text
language plpgsql
as $function$
declare
  _parts text[];
  _filename text;
begin
  select string_to_array(name, '/') into _parts;
  select _parts[array_length(_parts, 1)] into _filename;
  return reverse(split_part(reverse(_filename), '.', 1));
end
$function$;

grant all privileges on schema storage to supabase_storage_admin;
grant all privileges on all tables in schema storage to supabase_storage_admin;
grant all privileges on all sequences in schema storage to supabase_storage_admin;
alter role supabase_storage_admin set search_path = storage;
alter table storage.objects owner to supabase_storage_admin;
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.migrations owner to supabase_storage_admin;
alter function storage.foldername(text) owner to supabase_storage_admin;
alter function storage.filename(text) owner to supabase_storage_admin;
alter function storage.extension(text) owner to supabase_storage_admin;
grant all on schema storage to dashboard_user;
grant all on all sequences in schema storage to dashboard_user;
grant all on all routines in schema storage to dashboard_user;

-- -----------------------------------------------------------------------------
-- Realtime : publication vide, propriété de `postgres` pour que les migrations
-- puissent y ajouter leurs tables (le serveur Realtime n'est PAS fourni ici).
-- -----------------------------------------------------------------------------
set role postgres;
create publication supabase_realtime;
reset role;

-- -----------------------------------------------------------------------------
-- Rechargement automatique du cache de schéma de PostgREST après un DDL
-- (20220126121436_finer-postgrest-triggers.sql).
-- -----------------------------------------------------------------------------
create or replace function extensions.pgrst_ddl_watch() returns event_trigger as $$
declare
  cmd record;
begin
  for cmd in select * from pg_event_trigger_ddl_commands()
  loop
    if cmd.command_tag in (
      'CREATE SCHEMA', 'ALTER SCHEMA',
      'CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO', 'ALTER TABLE',
      'CREATE FOREIGN TABLE', 'ALTER FOREIGN TABLE',
      'CREATE VIEW', 'ALTER VIEW',
      'CREATE MATERIALIZED VIEW', 'ALTER MATERIALIZED VIEW',
      'CREATE FUNCTION', 'ALTER FUNCTION',
      'CREATE TRIGGER',
      'CREATE TYPE', 'ALTER TYPE',
      'CREATE RULE',
      'COMMENT'
    )
    and cmd.schema_name is distinct from 'pg_temp'
    then
      notify pgrst, 'reload schema';
    end if;
  end loop;
end;
$$ language plpgsql;

create or replace function extensions.pgrst_drop_watch() returns event_trigger as $$
declare
  obj record;
begin
  for obj in select * from pg_event_trigger_dropped_objects()
  loop
    if obj.object_type in (
      'schema', 'table', 'foreign table', 'view', 'materialized view',
      'function', 'trigger', 'type', 'rule'
    )
    and obj.is_temporary is false
    then
      notify pgrst, 'reload schema';
    end if;
  end loop;
end;
$$ language plpgsql;

create event trigger pgrst_ddl_watch on ddl_command_end
  execute procedure extensions.pgrst_ddl_watch();
create event trigger pgrst_drop_watch on sql_drop
  execute procedure extensions.pgrst_drop_watch();

-- -----------------------------------------------------------------------------
-- Suivi des migrations du projet (même table que la CLI Supabase).
-- -----------------------------------------------------------------------------
create schema if not exists supabase_migrations authorization postgres;
create table supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text
);
alter table supabase_migrations.schema_migrations owner to postgres;
