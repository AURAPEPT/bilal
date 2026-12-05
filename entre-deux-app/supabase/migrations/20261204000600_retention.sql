-- =============================================================================
-- Entre-Deux — 6/6 : durées de conservation, comptes inactifs, preuves retirées,
-- destinataires actifs (art. 24 §3 DSA)
--
-- Durées : docs/CONFORMITE.md §2. Celles qui ne découlent pas directement d'un texte
-- portent la mention « durée choisie, à valider par un juriste ».
--
-- Tout est réservé au service_role (tâche quotidienne src/app/api/cron/retention),
-- sauf average_monthly_active_members() (modérateurs et service_role).
-- Les fichiers Storage ne sont JAMAIS supprimés en SQL : list_orphan_media() les liste,
-- la tâche planifiée les supprime par l'API Storage.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Archive LCEN des comptes supprimés (décret n° 2021-1362 du 20 octobre 2021)
-- -----------------------------------------------------------------------------
-- Conservées après la suppression d'un compte pour répondre aux réquisitions judiciaires
-- (LCEN art. 6) et rien d'autre :
--   * identité civile (adresse e-mail) : 5 ans après la suppression ;
--   * identifiant et pseudonyme : 1 an après la suppression.
-- legal_hold (gel sur réquisition) se pose en SQL / service_role.
create table private.legal_retention (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  username text,
  email text,
  deleted_at timestamptz not null default now(),
  legal_hold boolean not null default false
);
create index legal_retention_deleted_idx on private.legal_retention (deleted_at);
create index legal_retention_user_idx on private.legal_retention (user_id) where user_id is not null;
create index legal_retention_email_idx on private.legal_retention (lower(email)) where email is not null;

-- BEFORE DELETE : le profil (pseudonyme) existe encore ; les suppressions en cascade
-- (profiles et tout le reste) n'ont lieu qu'ensuite. Une suppression « douce » de GoTrue
-- (UPDATE) n'est pas archivée : l'application utilise auth.admin.deleteUser(id) (définitive).
create or replace function private.archive_deleted_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.legal_retention (user_id, username, email)
  values (old.id, (select p.username from public.profiles p where p.id = old.id), old.email);
  return old;
end;
$$;

create trigger auth_users_archive_before_delete
  before delete on auth.users
  for each row execute function private.archive_deleted_account();

-- -----------------------------------------------------------------------------
-- 2. Activité des membres (comptes inactifs + destinataires actifs)
-- -----------------------------------------------------------------------------
-- Une ligne par compte : jour de la dernière activité (heure de Paris) et prévenance
-- avant suppression pour inactivité. Jamais dans profiles (lisible par les membres).
create table private.account_activity (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_active_on date,
  inactivity_notice_claimed_at timestamptz,  -- envoi en cours (évite les doublons)
  inactivity_notice_sent_at timestamptz      -- prévenance envoyée (horodatage)
);

-- Art. 24 §3 DSA : « membre actif ce mois-ci », sans autre détail. Les lignes d'un mois
-- sont agrégées puis supprimées par run_retention() dès que le mois est terminé.
-- Pas de clé étrangère : un compte supprimé en cours de mois reste compté pour ce mois.
create table private.active_member_months (
  month date not null,
  user_id uuid not null,
  constraint active_member_months_pkey primary key (month, user_id),
  constraint active_member_months_first_day check (extract(day from month) = 1)
);

-- Agrégat anonyme conservé : nombre de membres actifs distincts par mois.
create table private.monthly_active_members (
  month date primary key,
  active_members integer not null,
  computed_at timestamptz not null default now(),
  constraint monthly_active_members_first_day check (extract(day from month) = 1),
  constraint monthly_active_members_count check (active_members >= 0)
);

-- Appelée (service_role) après le rendu par requireProfile (src/lib/auth.ts), au plus une
-- fois par jour et par membre et par instance. Idempotente.
create or replace function public.record_member_activity(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Europe/Paris')::date;
begin
  if p_user_id is null or not exists (select 1 from public.profiles p where p.id = p_user_id) then
    return;
  end if;

  -- Une nouvelle activité annule toute prévenance d'inactivité en cours.
  insert into private.account_activity as a (user_id, last_active_on)
  values (p_user_id, v_day)
  on conflict (user_id) do update
  set last_active_on = excluded.last_active_on,
      inactivity_notice_claimed_at = null,
      inactivity_notice_sent_at = null
  where a.last_active_on is null or a.last_active_on < excluded.last_active_on;

  insert into private.active_member_months (month, user_id)
  values (date_trunc('month', v_day::timestamp)::date, p_user_id)
  on conflict do nothing;
end;
$$;

-- Moyenne mensuelle des destinataires actifs sur les 6 derniers mois COMPLETS (heure de
-- Paris), à communiquer à l'Arcom ou à la Commission sur demande (art. 24 §3 DSA).
-- Un « destinataire actif » = un membre connecté ayant ouvert au moins une page membre
-- dans le mois. months_counted < 6 si la plateforme a moins de 6 mois de mesures.
create or replace function public.average_monthly_active_members()
returns table (months_counted integer, first_month date, last_month date, average_active_members numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  v_from date := (date_trunc('month', now() at time zone 'Europe/Paris') - interval '6 months')::date;
begin
  if auth.uid() is not null and not public.is_moderator() then
    raise exception 'forbidden';
  end if;

  return query
  with months as (
    select m.month, m.active_members::numeric as members
    from private.monthly_active_members m
    where m.month >= v_from and m.month < v_current
    union all
    -- Mois terminés pas encore agrégés (tâche planifiée en retard).
    select a.month, count(*)::numeric
    from private.active_member_months a
    where a.month >= v_from and a.month < v_current
      and not exists (select 1 from private.monthly_active_members m where m.month = a.month)
    group by a.month
  )
  select count(*)::integer, min(x.month), max(x.month), round(avg(x.members), 1)
  from months x;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Comptes inactifs : suppression après 2 ans sans activité, prévenance ~30 jours avant
--    (recommandation CNIL sur les comptes inactifs ; durées à valider par un juriste)
-- -----------------------------------------------------------------------------
-- Dernière activité = la plus récente de : fin du dernier jour d'activité enregistré
-- (heure de Paris), dernière connexion GoTrue, création du compte.
-- Aucun compte visé par une décision ou un signalement gelé (legal_hold) n'est concerné.
create or replace function private.has_legal_hold(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.moderation_actions a where a.target_user_id = p_user_id and a.legal_hold)
      or exists (select 1 from public.reports r where r.target_user_id = p_user_id and r.legal_hold)
$$;

-- Réserve (pour une heure) les comptes à prévenir et les renvoie. Après un envoi réussi,
-- appeler mark_inactivity_warned() ; sans cela, ils seront proposés à nouveau plus tard.
-- email peut être NULL (aucune adresse : prévenance impossible, marquer quand même).
create or replace function public.claim_inactive_accounts_to_warn(p_limit integer default 50)
returns table (user_id uuid, email text, deletion_planned_on date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
begin
  -- Deux exécutions simultanées ne réservent jamais les mêmes comptes.
  perform pg_advisory_xact_lock(hashtext('public.claim_inactive_accounts_to_warn'));

  return query
  with candidates as (
    select u.id,
           u.email::text as email,
           greatest(((aa.last_active_on + 1)::timestamp at time zone 'Europe/Paris'), u.last_sign_in_at, u.created_at) as last_at,
           aa.inactivity_notice_sent_at as sent_at,
           aa.inactivity_notice_claimed_at as claimed_at
    from auth.users u
    join public.profiles p on p.id = u.id
    left join private.account_activity aa on aa.user_id = u.id
  ),
  picked as (
    select c.id, c.email, c.last_at
    from candidates c
    where c.last_at < v_now - interval '2 years' + interval '30 days'
      and (c.sent_at is null or c.sent_at < c.last_at)
      and (c.claimed_at is null or c.claimed_at < v_now - interval '1 hour')
      and not private.has_legal_hold(c.id)
    order by c.last_at
    limit greatest(coalesce(p_limit, 50), 0)
  ),
  claimed as (
    insert into private.account_activity as aa (user_id, inactivity_notice_claimed_at)
    select k.id, v_now from picked k
    on conflict on constraint account_activity_pkey
    do update set inactivity_notice_claimed_at = excluded.inactivity_notice_claimed_at
    returning aa.user_id
  )
  select k.id,
         k.email,
         (greatest(k.last_at + interval '2 years', v_now + interval '30 days') at time zone 'Europe/Paris')::date + 1
  from picked k
  join claimed c on c.user_id = k.id;
end;
$$;

-- Horodate la prévenance (seulement pour des comptes réservés par l'appel précédent).
create or replace function public.mark_inactivity_warned(p_user_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update private.account_activity a
  set inactivity_notice_sent_at = now(),
      inactivity_notice_claimed_at = null
  where a.user_id = any (p_user_ids)
    and a.inactivity_notice_claimed_at is not null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Comptes à supprimer : prévenus depuis au moins 30 jours, sans activité depuis la
-- prévenance, inactifs depuis plus de 2 ans. La suppression passe par
-- auth.admin.deleteUser(id) (archive LCEN automatique), puis les fichiers devenus
-- orphelins : list_orphan_media(p_owner => id, p_older_than => '0 seconds').
create or replace function public.inactive_accounts_to_delete(p_limit integer default 50)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id
  from (
    select u.id,
           aa.inactivity_notice_sent_at as sent_at,
           greatest(((aa.last_active_on + 1)::timestamp at time zone 'Europe/Paris'), u.last_sign_in_at, u.created_at) as last_at
    from auth.users u
    join private.account_activity aa on aa.user_id = u.id
    where aa.inactivity_notice_sent_at is not null
  ) x
  where x.sent_at <= now() - interval '30 days'
    and x.last_at <= x.sent_at
    and x.last_at < now() - interval '2 years'
    and not private.has_legal_hold(x.id)
  order by x.sent_at
  limit greatest(coalesce(p_limit, 50), 0)
$$;

-- -----------------------------------------------------------------------------
-- 4. Preuves des contenus terroristes retirés (règlement (UE) 2021/784, art. 6)
-- -----------------------------------------------------------------------------
-- Contenu retiré (ou rendu inaccessible) sur injonction ou par la modération, et données
-- associées, conservés 6 mois ; prolongeable sur demande d'une autorité (retain_until
-- repoussé ou legal_hold). Fichiers copiés dans le bucket privé `moderation-evidence`
-- (aucune politique : service_role seulement), chemin conseillé « {id}/{uuid}.{ext} ».
-- Table accessible au seul service_role (RLS active sans politique, aucun droit membre).
create table public.moderation_evidence (
  id uuid primary key default gen_random_uuid(),
  moderation_action_id uuid references public.moderation_actions (id) on delete set null,
  removal_order_reference text,
  content jsonb not null default '{}'::jsonb,
  storage_paths text[] not null default '{}',
  retain_until timestamptz not null default (now() + interval '6 months'),
  legal_hold boolean not null default false,
  created_at timestamptz not null default now(),
  constraint moderation_evidence_order_reference check (
    removal_order_reference is null
    or (
      char_length(btrim(removal_order_reference)) between 1 and 300
      and char_length(removal_order_reference) <= 300
      and removal_order_reference !~ '[[:cntrl:]]'
    )
  ),
  constraint moderation_evidence_paths check (cardinality(storage_paths) <= 20)
);
create index moderation_evidence_action_idx on public.moderation_evidence (moderation_action_id);
create index moderation_evidence_retain_idx on public.moderation_evidence (retain_until) where not legal_hold;
alter table public.moderation_evidence enable row level security;

-- -----------------------------------------------------------------------------
-- 5. Fichiers orphelins (liste seulement ; suppression par l'API Storage)
-- -----------------------------------------------------------------------------
-- Objets des 4 buckets créés il y a plus de p_older_than (24 h par défaut : laisse le
-- temps à un envoi de se terminer) et référencés nulle part :
--   avatars : profiles.avatar_path, communities.avatar_path ;
--   post-media : post_media.path ; message-media : messages.media_path ;
--   moderation-evidence : moderation_evidence.storage_paths ;
--   tous : chemins présents dans content_snapshot des signalements et décisions
--   (preuves conservées jusqu'à la purge de ces lignes).
-- p_owner : seulement le dossier « {p_owner}/ » (fichiers d'un compte supprimé).
create or replace function public.list_orphan_media(
  p_older_than interval default interval '24 hours',
  p_owner uuid default null,
  p_limit integer default 1000
)
returns table (bucket_id text, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  with snapshot_paths as (
    select distinct s.value #>> '{}' as path
    from (
      select r.content_snapshot as snap from public.reports r
      union all
      select a.content_snapshot from public.moderation_actions a where a.content_snapshot is not null
    ) x
    cross join lateral jsonb_path_query(x.snap, 'lax $.**') as s(value)
    where jsonb_typeof(s.value) = 'string'
      and (s.value #>> '{}') ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.[a-z0-9]+$'
  ),
  referenced as (
    select 'avatars'::text as bucket, p.avatar_path as path from public.profiles p where p.avatar_path is not null
    union all
    select 'avatars', c.avatar_path from public.communities c where c.avatar_path is not null
    union all
    select 'post-media', m.path from public.post_media m
    union all
    select 'message-media', m.media_path from public.messages m where m.media_path is not null
    union all
    select 'moderation-evidence', unnest(e.storage_paths) from public.moderation_evidence e
  )
  select o.bucket_id::text, o.name::text
  from storage.objects o
  where o.bucket_id in ('avatars', 'post-media', 'message-media', 'moderation-evidence')
    and o.created_at < now() - greatest(coalesce(p_older_than, interval '24 hours'), interval '0')
    and (p_owner is null or o.name like p_owner::text || '/%')
    and not exists (select 1 from referenced ref where ref.bucket = o.bucket_id and ref.path = o.name)
    and not exists (select 1 from snapshot_paths sp where sp.path = o.name)
  order by o.created_at
  limit greatest(coalesce(p_limit, 1000), 0);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Purge quotidienne : run_retention()
-- -----------------------------------------------------------------------------
-- Renvoie des compteurs (aucune donnée personnelle). Idempotente ; une seule exécution à
-- la fois (verrou consultatif : un second appel simultané renvoie {"skipped": true}).
create or replace function public.run_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_month date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  v_result jsonb := '{}'::jsonb;
  n bigint;
  n_lifts bigint;
begin
  if not pg_try_advisory_xact_lock(hashtext('public.run_retention')) then
    return jsonb_build_object('skipped', true);
  end if;

  -- Notifications : 3 mois (durée choisie, à valider par un juriste).
  delete from public.notifications x where x.created_at < v_now - interval '3 months';
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('notifications', n);

  -- Offres : 3 mois après expires_at, avec leurs intérêts (durée choisie, à valider par un juriste).
  delete from public.offer_interests i
  using public.job_offers o
  where o.id = i.offer_id and o.expires_at < v_now - interval '3 months';
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('offer_interests', n);

  delete from public.job_offers o where o.expires_at < v_now - interval '3 months';
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('job_offers', n);

  -- Décisions de modération : 1 an après la décision, ou après la fin effective d'une
  -- suspension si elle est plus tardive (fin prévue, levée anticipée, ou suppression du
  -- compte), sauf gel de la décision, de son signalement ou d'une preuve encore conservée
  -- (durée choisie, cohérente avec la LCEN, à valider par un juriste).
  delete from public.moderation_actions a
  where a.action not in ('report_dismissed', 'suspension_lifted')
    and not a.legal_hold
    and greatest(
      a.created_at,
      case when a.action = 'account_suspended' then
        least(
          a.suspended_until,
          coalesce(
            (select min(l.created_at) from public.moderation_actions l
             where l.action = 'suspension_lifted'
               and l.target_user_id = a.target_user_id
               and l.created_at >= a.created_at),
            'infinity'::timestamptz
          ),
          case when a.target_user_id is null then a.created_at else 'infinity'::timestamptz end
        )
      else a.created_at end
    ) < v_now - interval '1 year'
    and not exists (select 1 from public.reports r where r.id = a.report_id and r.legal_hold)
    and not exists (
      select 1 from public.moderation_evidence e
      where e.moderation_action_id = a.id and (e.legal_hold or e.retain_until > v_now)
    );
  get diagnostics n = row_count;

  -- Levées de suspension : 1 an, mais jamais avant la suspension qu'elles ont levée.
  delete from public.moderation_actions a
  where a.action = 'suspension_lifted'
    and not a.legal_hold
    and a.created_at < v_now - interval '1 year'
    and not exists (select 1 from public.reports r where r.id = a.report_id and r.legal_hold)
    and not exists (
      select 1 from public.moderation_actions s
      where s.action = 'account_suspended'
        and s.target_user_id = a.target_user_id
        and s.created_at <= a.created_at
    );
  get diagnostics n_lifts = row_count;
  v_result := v_result || jsonb_build_object('moderation_actions', n + n_lifts);

  -- Signalements suivis d'une mesure : 1 an après la décision, tant qu'aucune décision
  -- conservée ne s'y rattache (même signalement ou même cible), sauf gel.
  delete from public.reports r
  where r.status = 'actioned'
    and not r.legal_hold
    and coalesce(r.resolved_at, r.created_at) < v_now - interval '1 year'
    and not exists (
      select 1 from public.moderation_actions a
      where a.report_id = r.id
         or (a.target_type = r.target_type and a.target_id = r.target_id and a.action <> 'report_dismissed')
    );
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('reports_actioned', n);

  -- Classements sans suite : 6 mois (durée choisie, à valider par un juriste).
  delete from public.moderation_actions a
  where a.action = 'report_dismissed'
    and not a.legal_hold
    and a.created_at < v_now - interval '6 months'
    and not exists (select 1 from public.reports r where r.id = a.report_id and r.legal_hold);
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('dismissals', n);

  delete from public.reports r
  where r.status = 'dismissed'
    and not r.legal_hold
    and coalesce(r.resolved_at, r.created_at) < v_now - interval '6 months'
    and not exists (select 1 from public.moderation_actions a where a.report_id = r.id and a.legal_hold);
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('reports_dismissed', n);

  -- Notices publiques (art. 16 DSA) : 6 mois si classées sans suite, 1 an si suivies
  -- d'une mesure (durées choisies, à valider par un juriste). Jamais si ouvertes ou gelées.
  delete from public.public_notices x
  where x.status <> 'open'
    and not x.legal_hold
    and coalesce(x.resolved_at, x.created_at)
        < v_now - case when x.status = 'dismissed' then interval '6 months' else interval '1 year' end;
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('public_notices', n);

  -- Preuves de contenus terroristes : retain_until (6 mois par défaut), sauf gel. Les
  -- fichiers deviennent orphelins et sont supprimés par la tâche planifiée (API Storage).
  delete from public.moderation_evidence e where not e.legal_hold and e.retain_until < v_now;
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('moderation_evidence', n);

  -- Archive LCEN (décret n° 2021-1362) : ligne (adresse e-mail) supprimée à 5 ans,
  -- identifiant et pseudonyme effacés à 1 an, sauf gel.
  delete from private.legal_retention x where not x.legal_hold and x.deleted_at < v_now - interval '5 years';
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('legal_retention_deleted', n);

  update private.legal_retention x
  set user_id = null, username = null
  where not x.legal_hold
    and x.deleted_at < v_now - interval '1 year'
    and (x.user_id is not null or x.username is not null);
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('legal_retention_pseudonymised', n);

  -- Journal des limites de débit : fenêtres de 24 h au plus.
  delete from private.rate_limit_events x where x.created_at < v_now - interval '25 hours';
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('rate_limit_events', n);

  -- Destinataires actifs : agrégation des mois terminés, puis suppression des lignes par membre.
  insert into private.monthly_active_members (month, active_members)
  select a.month, count(*)
  from private.active_member_months a
  where a.month < v_month
  group by a.month
  on conflict (month) do nothing;
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('active_months_aggregated', n);

  delete from private.active_member_months a
  where a.month < v_month
    and exists (select 1 from private.monthly_active_members m where m.month = a.month);
  get diagnostics n = row_count;
  v_result := v_result || jsonb_build_object('active_member_rows', n);

  return v_result || jsonb_build_object('ran_at', v_now);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Droits : service_role seulement (les migrations précédentes laissent aux nouvelles
--    fonctions et tables de public les droits par défaut de Supabase : on les retire)
-- -----------------------------------------------------------------------------
revoke all on public.moderation_evidence from public, anon, authenticated;
grant all on public.moderation_evidence to service_role;
revoke all on table private.legal_retention, private.account_activity, private.active_member_months,
  private.monthly_active_members from public, anon, authenticated;
revoke all on function
  private.archive_deleted_account(),
  private.has_legal_hold(uuid)
from public, anon, authenticated;

revoke all on function
  public.record_member_activity(uuid),
  public.average_monthly_active_members(),
  public.claim_inactive_accounts_to_warn(integer),
  public.mark_inactivity_warned(uuid[]),
  public.inactive_accounts_to_delete(integer),
  public.list_orphan_media(interval, uuid, integer),
  public.run_retention()
from public, anon, authenticated;

grant execute on function
  public.record_member_activity(uuid),
  public.average_monthly_active_members(),
  public.claim_inactive_accounts_to_warn(integer),
  public.mark_inactivity_warned(uuid[]),
  public.inactive_accounts_to_delete(integer),
  public.list_orphan_media(interval, uuid, integer),
  public.run_retention()
to service_role;

-- Modérateurs (le contrôle is_moderator() est fait dans la fonction).
grant execute on function public.average_monthly_active_members() to authenticated;
