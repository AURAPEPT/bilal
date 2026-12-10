-- =============================================================================
-- Durcissements issus de l'audit de sécurité (phase 3, coordinateur).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Avatar d'une communauté : uniquement un fichier existant, envoyé par la personne
--    qui le pose (dossier « {auth.uid()}/ »). Sinon un groupe pourrait reprendre la photo
--    d'un autre membre, qui survivrait alors à la suppression de son compte (art. 17 RGPD).
--    Le service_role (auth.uid() nul) n'est pas concerné.
-- -----------------------------------------------------------------------------
create or replace function private.communities_avatar_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if new.avatar_path is null or v_uid is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.avatar_path is not distinct from old.avatar_path then
    return new;
  end if;
  if split_part(new.avatar_path, '/', 1) <> v_uid::text
     or not exists (
       select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = new.avatar_path
     )
  then
    raise exception 'invalid_media'
      using hint = 'L''avatar d''un groupe doit être un fichier envoyé par la personne qui le pose.';
  end if;
  return new;
end;
$$;

create trigger communities_avatar_guard
  before insert or update of avatar_path on public.communities
  for each row execute function private.communities_avatar_guard();

-- -----------------------------------------------------------------------------
-- 3. Profils : les colonnes de conformité et de modération (date de suspension,
--    acceptation des CGU, attestation d'âge) ne sont plus lisibles par les autres membres
--    (minimisation, art. 5.1.c RGPD : une sanction n'a pas à être visible de tous).
--    Le membre lit son propre profil complet par my_profile().
-- -----------------------------------------------------------------------------
revoke select on public.profiles from authenticated;
grant select (id, username, display_name, avatar_path, bio, job_search, city, status, onboarded_at, created_at, updated_at)
  on public.profiles to authenticated;

create or replace function public.my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.profiles p where p.id = (select auth.uid());
$$;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Formulaire public /signaler (art. 16 DSA) : limites par demandeur, en plus de la
--    limite globale (300 / 24 h), pour que le formulaire ne serve ni à envoyer des e-mails
--    en masse ni à saturer le canal de notification.
--    - form_nonce : identifiant à usage unique du formulaire affiché (jeton signé côté
--      serveur) ; un même formulaire ne peut être envoyé qu'une fois.
--    - requester_hash : empreinte HMAC de l'adresse IP calculée par le serveur (jamais l'IP
--      en clair). Transitoire : déplacée par le trigger dans private.notice_rate_events
--      et jamais stockée avec la notice. Les empreintes de plus de 24 h sont effacées à
--      chaque notice et par la tâche quotidienne (purge_notice_rate_events) : 48 h au plus.
--    - 3 notices par adresse e-mail et 5 par empreinte d'IP sur 24 h.
-- -----------------------------------------------------------------------------
alter table public.public_notices
  add column form_nonce text,
  add column requester_hash text,
  add constraint public_notices_form_nonce_format check (form_nonce is null or form_nonce ~ '^[A-Za-z0-9_-]{16,64}$'),
  add constraint public_notices_requester_hash_format check (requester_hash is null or requester_hash ~ '^[A-Za-z0-9_-]{16,128}$');

create unique index public_notices_form_nonce_key on public.public_notices (form_nonce) where form_nonce is not null;
create index public_notices_reporter_email_idx on public.public_notices (lower(reporter_email), created_at desc)
  where reporter_email is not null;

create table private.notice_rate_events (
  requester_hash text not null,
  created_at timestamptz not null default now()
);
create index notice_rate_events_lookup_idx on private.notice_rate_events (requester_hash, created_at desc);
revoke all on private.notice_rate_events from public, anon, authenticated;

create or replace function private.public_notices_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('public_notices', 0));
  select count(*) into v_count
  from public.public_notices n
  where n.created_at > now() - interval '24 hours';
  if v_count >= 300 then
    raise exception 'rate_limited' using hint = 'Limite globale : 300 notices publiques par 24 h.';
  end if;

  if new.reporter_email is not null then
    select count(*) into v_count
    from public.public_notices n
    where lower(n.reporter_email) = lower(new.reporter_email)
      and n.created_at > now() - interval '24 hours';
    if v_count >= 3 then
      raise exception 'rate_limited' using hint = 'Limite : 3 notices par adresse e-mail et par 24 h.';
    end if;
  end if;

  if new.requester_hash is not null then
    delete from private.notice_rate_events e where e.created_at < now() - interval '24 hours';
    select count(*) into v_count
    from private.notice_rate_events e
    where e.requester_hash = new.requester_hash
      and e.created_at > now() - interval '24 hours';
    if v_count >= 5 then
      raise exception 'rate_limited' using hint = 'Limite : 5 notices par connexion et par 24 h.';
    end if;
    insert into private.notice_rate_events (requester_hash) values (new.requester_hash);
  end if;
  -- L'empreinte n'est jamais conservée avec la notice.
  new.requester_hash := null;

  new.status := 'open';
  new.resolved_at := null;
  new.decision_note := null;
  new.acknowledged_at := null;
  new.decision_notified_at := null;
  new.authorities_notified_at := null;
  new.authorities_note := null;
  new.legal_hold := false;
  new.created_at := now();
  return new;
end;
$$;

-- Purge quotidienne (route /api/cron/retention), même si aucune notice n'arrive.
create or replace function public.purge_notice_rate_events()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from private.notice_rate_events e where e.created_at < now() - interval '24 hours';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.purge_notice_rate_events() from public, anon, authenticated;
grant execute on function public.purge_notice_rate_events() to service_role;

revoke all on function private.communities_avatar_guard() from public, anon, authenticated;
revoke all on function private.public_notices_before_insert() from public, anon, authenticated;
