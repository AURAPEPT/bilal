-- =============================================================================
-- Entre-Deux — 9 : communauté (v1.1)
--
-- 1. Sorties « Je viens » : un membre indique qu'il vient à une sortie (post de la
--    catégorie « sortie »). Une ligne par membre et par post ; compteur fiable sur le post
--    (même modèle que les likes) ; limite anti-spam.
-- 2. « Coups de pouce » : sur son profil, un membre indique en quoi il peut aider
--    (liste fermée de sujets, 5 au plus) ; recherche « Qui peut m'aider ? » par sujet.
-- 3. Export RGPD : les participations rejoignent export_my_data() (les sujets d'aide y
--    sont déjà, avec le profil).
--
-- Pas de texte libre dans ce lot : le filtre de contenu (migration 8) n'a rien à
-- contrôler ici (les sujets d'aide sont des codes d'une liste fermée).
--
-- Pas de notification « X vient à ta sortie » dans cette migration, par choix :
--   - ajouter une valeur à l'énumération notification_type (ALTER TYPE … ADD VALUE) est
--     possible dans une transaction depuis PostgreSQL 12, mais la valeur n'est utilisable
--     qu'après le commit : c'est gérable ;
--   - le vrai problème est côté clients : l'écran Notifications de l'appli v1.0 (déjà
--     installée) et du site associe une icône et un texte à CHAQUE type, sans cas par
--     défaut. Un type inconnu ferait planter la liste des notifications des appareils
--     qui n'ont pas la mise à jour.
--   → À faire dans une migration suivante, une fois en ligne une version de l'appli qui
--     ignore (ou affiche sobrement) les types inconnus : valeur 'post_participant'
--     (entity_id = posts.id), notification créée par private.post_participants_after_insert
--     et retirée par private.post_participants_after_delete, comme pour 'post_like'.
--
-- Codes d'erreur : rate_limited (limite), et les refus RLS habituels (42501).
-- =============================================================================

-- =============================================================================
-- 1. Sorties : « Je viens »
-- =============================================================================

alter table public.posts
  add column participant_count integer not null default 0,
  add constraint posts_participant_count_positive check (participant_count >= 0);

-- Une participation par membre et par sortie. Supprimée avec le post ou le compte.
create table public.post_participants (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint post_participants_pkey primary key (post_id, user_id)
);
create index post_participants_user_idx on public.post_participants (user_id);
-- Liste des participants d'une sortie, dans l'ordre d'arrivée.
create index post_participants_post_created_idx on public.post_participants (post_id, created_at);

-- Limite anti-spam (même principe que les likes : venir / ne plus venir en boucle).
create trigger post_participants_rate_limit before insert on public.post_participants
  for each row execute function private.enforce_rate_limit('participation', '20', '1 minute', '100', '1 day');

-- Compteur (comme like_count).
create or replace function private.post_participants_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.posts p
  set participant_count = p.participant_count + 1
  where p.id = new.post_id;
  return null;
end;
$$;

create trigger post_participants_after_insert
  after insert on public.post_participants
  for each row execute function private.post_participants_after_insert();

create or replace function private.post_participants_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.posts p
  set participant_count = greatest(p.participant_count - 1, 0)
  where p.id = old.post_id;
  return null;
end;
$$;

create trigger post_participants_after_delete
  after delete on public.post_participants
  for each row execute function private.post_participants_after_delete();

-- Un post qui n'est plus une sortie n'a plus de participants.
create or replace function private.posts_after_update_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.category = 'sortie' and new.category <> 'sortie' then
    delete from public.post_participants pp where pp.post_id = new.id;
  end if;
  return null;
end;
$$;

create trigger posts_after_update_category
  after update of category on public.posts
  for each row execute function private.posts_after_update_category();

-- Bloquer quelqu'un retire sa participation à mes sorties, et la mienne aux siennes.
create or replace function private.blocks_after_insert_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.post_participants pp
  using public.posts p
  where p.id = pp.post_id
    and (
      (p.author_id = new.blocker_id and pp.user_id = new.blocked_id)
      or (p.author_id = new.blocked_id and pp.user_id = new.blocker_id)
    );
  return null;
end;
$$;

create trigger blocks_after_insert_participants
  after insert on public.blocks
  for each row execute function private.blocks_after_insert_participants();

revoke all on function private.post_participants_after_insert() from public, anon, authenticated;
revoke all on function private.post_participants_after_delete() from public, anon, authenticated;
revoke all on function private.posts_after_update_category() from public, anon, authenticated;
revoke all on function private.blocks_after_insert_participants() from public, anon, authenticated;

-- RLS et privilèges (Supabase accorde ALL par défaut : on repart de zéro).
alter table public.post_participants enable row level security;
revoke all on public.post_participants from anon, authenticated;
grant select, delete on public.post_participants to authenticated;
grant insert (post_id, user_id) on public.post_participants to authenticated;
grant all on public.post_participants to service_role;

-- Lecture : ses propres participations (toujours, pour pouvoir les retirer) ; celles des
-- autres si le post est visible et qu'aucun blocage ne les sépare du lecteur.
create policy "post_participants: lecture si le post est visible"
  on public.post_participants for select to authenticated
  using (
    user_id = (select auth.uid())
    or (public.can_view_post(post_id) and not public.is_blocked_between(user_id, (select auth.uid())))
  );

-- Participation par soi, membre actif, à une sortie visible dont on n'est pas l'auteur.
create policy "post_participants: participation par soi à une sortie visible"
  on public.post_participants for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.is_active_user())
    and public.can_view_post(post_id)
    and exists (
      select 1 from public.posts p
      where p.id = post_id
        and p.category = 'sortie'
        and p.author_id <> (select auth.uid())
    )
  );

create policy "post_participants: retrait de sa participation"
  on public.post_participants for delete to authenticated
  using (user_id = (select auth.uid()));

-- =============================================================================
-- 2. « Coups de pouce » : ce en quoi je peux aider
-- =============================================================================
-- Liste fermée, identique à HELP_TOPICS (src/lib/profiles/types.ts, copiée dans l'appli
-- par sync:shared). Ajouter un sujet : nouvelle migration qui remplace la contrainte.

alter table public.profiles
  add column help_topics text[] not null default '{}',
  add constraint profiles_help_topics_valid check (
    cardinality(help_topics) <= 5
    and help_topics <@ array[
      'cv', 'lettre', 'entretien', 'demarches', 'informatique', 'permis', 'langues', 'orientation'
    ]::text[]
  );

-- Recherche « Qui peut m'aider ? » : help_topics @> array['cv'] (opérateur cs de PostgREST).
create index profiles_help_topics_idx on public.profiles using gin (help_topics);

-- Sans doublon, à plat, dans l'ordre alphabétique (l'affichage suit l'ordre de
-- HELP_TOPICS) ; null devient la liste vide. Une valeur inconnue ou un élément nul est
-- conservé : la contrainte le refuse ensuite.
create or replace function private.profiles_normalize_help_topics()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.help_topics := coalesce(
    array(select distinct t from unnest(new.help_topics) as t order by t),
    '{}'::text[]
  );
  return new;
end;
$$;

create trigger profiles_normalize_help_topics
  before insert or update of help_topics on public.profiles
  for each row execute function private.profiles_normalize_help_topics();

revoke all on function private.profiles_normalize_help_topics() from public, anon, authenticated;

-- Lisible par les membres comme le reste du profil public ; modifiable par soi seulement
-- (politique « profiles: modification de son propre profil », hors suspension).
grant select (help_topics) on public.profiles to authenticated;
grant update (help_topics) on public.profiles to authenticated;

-- =============================================================================
-- 3. Export RGPD : + post_participations (participations du membre aux sorties).
--    Copie de la migration 2, avec une seule clé en plus.
-- =============================================================================
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select jsonb_build_object(
    'format', 'entre-deux-export-v1',
    'exported_at', now(),
    'account', (
      select jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'created_at', u.created_at,
        'last_sign_in_at', u.last_sign_in_at
      )
      from auth.users u where u.id = v_uid
    ),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'posts', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at) from public.posts p where p.author_id = v_uid
    ), '[]'::jsonb),
    'post_media', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at) from public.post_media m where m.owner_id = v_uid
    ), '[]'::jsonb),
    'post_likes', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.created_at) from public.post_likes l where l.user_id = v_uid
    ), '[]'::jsonb),
    -- Migration 9 : sorties auxquelles le membre a dit « Je viens ».
    'post_participations', coalesce((
      select jsonb_agg(to_jsonb(pp) order by pp.created_at)
      from public.post_participants pp where pp.user_id = v_uid
    ), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.created_at) from public.comments c where c.author_id = v_uid
    ), '[]'::jsonb),
    'friendships', coalesce((
      select jsonb_agg(to_jsonb(f) order by f.created_at)
      from public.friendships f
      where f.requester_id = v_uid or f.addressee_id = v_uid
    ), '[]'::jsonb),
    'blocks', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.created_at) from public.blocks b where b.blocker_id = v_uid
    ), '[]'::jsonb),
    'job_offers', coalesce((
      select jsonb_agg(to_jsonb(o) order by o.created_at) from public.job_offers o where o.author_id = v_uid
    ), '[]'::jsonb),
    'offer_interests', coalesce((
      select jsonb_agg(to_jsonb(i) order by i.created_at) from public.offer_interests i where i.user_id = v_uid
    ), '[]'::jsonb),
    'community_memberships', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'community_id', m.community_id,
          'community_slug', c.slug,
          'community_name', c.name,
          'role', m.role,
          'status', m.status,
          'created_at', m.created_at
        ) order by m.created_at
      )
      from public.community_members m
      join public.communities c on c.id = m.community_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'conversation_memberships', coalesce((
      select jsonb_agg(
        to_jsonb(cm) || jsonb_build_object(
          'conversation_is_group', c.is_group,
          'conversation_title', c.title,
          'conversation_created_at', c.created_at,
          'conversation_created_by_me', c.created_by is not distinct from v_uid
        ) order by cm.created_at
      )
      from public.conversation_members cm
      join public.conversations c on c.id = cm.conversation_id
      where cm.user_id = v_uid
    ), '[]'::jsonb),
    'communities_owned', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id, 'slug', c.slug, 'name', c.name, 'description', c.description,
          'visibility', c.visibility, 'avatar_path', c.avatar_path, 'created_at', c.created_at
        ) order by c.created_at
      )
      from public.communities c where c.owner_id = v_uid
    ), '[]'::jsonb),
    'activity', jsonb_build_object(
      'last_active_on', (select a.last_active_on from private.account_activity a where a.user_id = v_uid),
      'inactivity_notice_sent_at',
        (select a.inactivity_notice_sent_at from private.account_activity a where a.user_id = v_uid),
      'active_months', coalesce((
        select jsonb_agg(m.month order by m.month) from private.active_member_months m where m.user_id = v_uid
      ), '[]'::jsonb)
    ),
    'messages_sent', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at) from public.messages m where m.sender_id = v_uid
    ), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.created_at) from public.notifications n where n.user_id = v_uid
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id, 'target_type', r.target_type, 'target_id', r.target_id,
          'reason', r.reason, 'details', r.details, 'content_snapshot', r.content_snapshot,
          'status', r.status, 'resolved_at', r.resolved_at, 'resolution_note', r.resolution_note,
          'authorities_notified_at', r.authorities_notified_at, 'authorities_note', r.authorities_note,
          'legal_hold', r.legal_hold, 'created_at', r.created_at
        ) order by r.created_at
      )
      from public.reports r where r.reporter_id = v_uid
    ), '[]'::jsonb),
    -- Décisions me concernant (sans l'identité du modérateur).
    'moderation_decisions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', a.id, 'target_type', a.target_type, 'target_id', a.target_id,
          'report_id', a.report_id, 'action', a.action, 'reason_category', a.reason_category,
          'ground_type', a.ground_type, 'ground_reference', a.ground_reference, 'automated', a.automated,
          'statement', a.statement, 'suspended_until', a.suspended_until,
          'content_snapshot', a.content_snapshot, 'created_at', a.created_at
        ) order by a.created_at
      )
      from public.moderation_actions a
      where a.target_user_id = v_uid and a.action <> 'report_dismissed'
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;
