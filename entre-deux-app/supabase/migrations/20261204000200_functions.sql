-- =============================================================================
-- Entre-Deux — 2/5 : fonctions utilitaires (RLS) et RPC
--
-- Toutes les fonctions sont `security definer` + `set search_path = ''` et
-- n'utilisent que des noms entièrement qualifiés : elles lisent les tables en
-- tant que propriétaire (pas de RLS => aucune récursion de politiques).
--
-- Confidentialité : les fonctions utilitaires sont appelables via l'API (elles
-- doivent l'être pour être utilisées dans les politiques RLS). Elles ne répondent
-- donc QUE pour l'utilisateur appelant : si `auth.uid()` est défini et n'est pas
-- l'une des personnes concernées, elles renvoient NULL (aucune fuite du graphe
-- social ou des blocages d'autrui). NULL est traité comme « refusé » dans les
-- politiques.
--
-- Erreurs des RPC : `raise exception '<code>'` (SQLSTATE P0001). Le message est un
-- code stable que l'application traduit en français :
--   not_authenticated, not_onboarded, account_suspended, invalid_target, not_found,
--   not_friends, invalid_members, too_many_members, invalid_conversation, slug_taken,
--   already_friends, already_requested, request_pending, forbidden, invalid_media,
--   invalid_report, invalid_suspension, invalid_moderator, rate_limited
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Utilitaires utilisés par les politiques RLS
-- -----------------------------------------------------------------------------

-- Vrai si a a bloqué b ou b a bloqué a.
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when a is null or b is null then false
    when auth.uid() is not null and auth.uid() <> a and auth.uid() <> b then null
    else exists (
      select 1
      from public.blocks bl
      where (bl.blocker_id = a and bl.blocked_id = b)
         or (bl.blocker_id = b and bl.blocked_id = a)
    )
  end
$$;

-- Vrai si a et b sont amis (demande acceptée).
create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when a is null or b is null or a = b then false
    when auth.uid() is not null and auth.uid() <> a and auth.uid() <> b then null
    else exists (
      select 1
      from public.friendships f
      where f.status = 'accepted'
        and least(f.requester_id, f.addressee_id) = least(a, b)
        and greatest(f.requester_id, f.addressee_id) = greatest(a, b)
    )
  end
$$;

-- Vrai si uid est membre ACTIF de la communauté cid.
create or replace function public.is_community_member(cid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when cid is null or uid is null then false
    when auth.uid() is not null and auth.uid() <> uid then null
    else exists (
      select 1
      from public.community_members m
      where m.community_id = cid and m.user_id = uid and m.status = 'active'
    )
  end
$$;

-- Vrai si uid est membre de la conversation cid.
create or replace function public.is_conversation_member(cid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when cid is null or uid is null then false
    when auth.uid() is not null and auth.uid() <> uid then null
    else exists (
      select 1
      from public.conversation_members m
      where m.conversation_id = cid and m.user_id = uid
    )
  end
$$;

-- Rôle ACTIF de l'utilisateur courant dans la communauté (null si non membre actif).
create or replace function public.my_community_role(cid uuid)
returns public.community_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.community_members m
  where m.community_id = cid
    and m.user_id = auth.uid()
    and m.status = 'active'
$$;

-- Vrai si l'utilisateur courant a terminé l'onboarding (CGU acceptées, âge attesté).
create or replace function public.current_user_onboarded()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.onboarded_at is not null
  )
$$;

-- Vrai si l'utilisateur courant peut publier : onboarding fait ET pas suspendu.
-- Utilisé par toutes les politiques d'insertion de contenu (posts, commentaires,
-- messages, offres, likes, demandes d'ami, médias…) et par les RPC qui créent du contenu.
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.onboarded_at is not null
      and (p.suspended_until is null or p.suspended_until <= now())
  )
$$;

-- Vrai si l'utilisateur courant est modérateur (et n'est pas lui-même suspendu).
create or replace function public.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.moderators m
    join public.profiles p on p.id = m.user_id
    where m.user_id = auth.uid()
      and (p.suspended_until is null or p.suspended_until <= now())
  )
$$;

-- Lève not_authenticated / not_onboarded / account_suspended selon l'état du compte courant.
create or replace function private.assert_active_user()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_profile from public.profiles p where p.id = auth.uid();
  if not found or v_profile.onboarded_at is null then
    raise exception 'not_onboarded';
  end if;
  if v_profile.suspended_until is not null and v_profile.suspended_until > now() then
    raise exception 'account_suspended';
  end if;
end;
$$;

-- Règle de visibilité d'un post (à partir des colonnes de la ligne).
create or replace function public.can_view_post_row(
  p_author uuid,
  p_visibility public.post_visibility,
  p_community uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then false
    when p_author = auth.uid() then true
    when public.is_blocked_between(p_author, auth.uid()) then false
    when p_community is not null then exists (
      select 1
      from public.communities c
      where c.id = p_community
        and (c.visibility = 'public' or public.is_community_member(c.id, auth.uid()))
    )
    when p_visibility = 'public' then true
    else coalesce(public.are_friends(p_author, auth.uid()), false)
  end
$$;

-- Vrai si l'utilisateur courant peut voir le post.
create or replace function public.can_view_post(post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select public.can_view_post_row(p.author_id, p.visibility, p.community_id)
    from public.posts p
    where p.id = can_view_post.post_id
  ), false)
$$;

-- Lecture d'un fichier du bucket post-media : rattaché à un post visible.
create or replace function public.can_read_post_media(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.post_media pm
    join public.posts p on p.id = pm.post_id
    where pm.path = object_name
      and public.can_view_post_row(p.author_id, p.visibility, p.community_id)
  )
$$;

-- Lecture d'un fichier du bucket message-media : membre de la conversation du message.
create or replace function public.can_read_message_media(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages m
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
    where m.media_path = object_name
      -- Blocage : les photos de l'autre personne deviennent illisibles (comme ses messages).
      and (m.sender_id = auth.uid() or not coalesce(public.is_blocked_between(m.sender_id, auth.uid()), true))
  )
$$;

-- Autre participant d'une conversation 1:1 (à partir de dm_key), du point de vue de `me`.
create or replace function private.dm_other(dm_key text, me uuid)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when dm_key is null then null
    when split_part(dm_key, ':', 1)::uuid = me then split_part(dm_key, ':', 2)::uuid
    else split_part(dm_key, ':', 1)::uuid
  end
$$;

-- Vrai si l'utilisateur courant peut écrire dans la conversation :
-- membre ; en 1:1, toujours ami avec l'autre et aucun blocage.
create or replace function public.can_send_message(conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    join public.conversation_members cm
      on cm.conversation_id = c.id and cm.user_id = auth.uid()
    where c.id = can_send_message.conversation_id
      and (
        c.is_group
        or (
          coalesce(public.are_friends(auth.uid(), private.dm_other(c.dm_key, auth.uid())), false)
          and not coalesce(public.is_blocked_between(auth.uid(), private.dm_other(c.dm_key, auth.uid())), true)
        )
      )
  )
$$;

-- -----------------------------------------------------------------------------
-- Interne : contenus signalables (modération)
-- -----------------------------------------------------------------------------

-- Auteur / propriétaire d'un contenu (null si le contenu n'existe pas).
create or replace function private.content_owner(p_type public.report_target, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'post' then (select x.author_id from public.posts x where x.id = p_id)
    when 'comment' then (select x.author_id from public.comments x where x.id = p_id)
    when 'message' then (select x.sender_id from public.messages x where x.id = p_id)
    when 'profile' then (select x.id from public.profiles x where x.id = p_id)
    when 'offer' then (select x.author_id from public.job_offers x where x.id = p_id)
    when 'community' then (select x.owner_id from public.communities x where x.id = p_id)
  end
$$;

-- Vrai si l'utilisateur courant peut signaler ce contenu : il doit pouvoir le voir
-- (mêmes règles que la RLS) ; un message : être membre de la conversation.
create or replace function private.can_report(p_type public.report_target, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'post' then public.can_view_post(p_id)
    when 'comment' then exists (
      select 1 from public.comments c
      where c.id = p_id
        and public.can_view_post(c.post_id)
        and not coalesce(public.is_blocked_between(c.author_id, auth.uid()), true)
    )
    when 'message' then exists (
      select 1 from public.messages m
      where m.id = p_id
        and coalesce(public.is_conversation_member(m.conversation_id, auth.uid()), false)
    )
    when 'profile' then exists (
      select 1 from public.profiles p
      where p.id = p_id
        and p.onboarded_at is not null
        and not coalesce(public.is_blocked_between(p.id, auth.uid()), true)
    )
    when 'offer' then exists (
      select 1 from public.job_offers o
      where o.id = p_id
        and not coalesce(public.is_blocked_between(o.author_id, auth.uid()), true)
    )
    when 'community' then exists (select 1 from public.communities c where c.id = p_id)
    else false
  end
$$;

-- Copie figée d'un contenu (null s'il n'existe pas), pour reports et moderation_actions.
create or replace function private.content_snapshot(p_type public.report_target, p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'post' then (
      select jsonb_build_object(
        'type', 'post', 'id', x.id, 'author_id', x.author_id, 'author_username', a.username,
        'body', x.body, 'category', x.category, 'visibility', x.visibility,
        'community_id', x.community_id, 'created_at', x.created_at, 'edited_at', x.edited_at,
        'media', coalesce((
          select jsonb_agg(jsonb_build_object('path', m.path, 'kind', m.kind, 'position', m.position) order by m.position)
          from public.post_media m where m.post_id = x.id
        ), '[]'::jsonb)
      )
      from public.posts x join public.profiles a on a.id = x.author_id
      where x.id = p_id
    )
    when 'comment' then (
      select jsonb_build_object(
        'type', 'comment', 'id', x.id, 'post_id', x.post_id, 'author_id', x.author_id,
        'author_username', a.username, 'body', x.body, 'created_at', x.created_at
      )
      from public.comments x join public.profiles a on a.id = x.author_id
      where x.id = p_id
    )
    when 'message' then (
      select jsonb_build_object(
        'type', 'message', 'id', x.id, 'conversation_id', x.conversation_id, 'is_group', c.is_group,
        'sender_id', x.sender_id, 'sender_username', a.username, 'body', x.body,
        'media_path', x.media_path, 'media_kind', x.media_kind, 'created_at', x.created_at
      )
      from public.messages x
      join public.conversations c on c.id = x.conversation_id
      join public.profiles a on a.id = x.sender_id
      where x.id = p_id
    )
    when 'profile' then (
      select jsonb_build_object(
        'type', 'profile', 'id', x.id, 'username', x.username, 'display_name', x.display_name,
        'avatar_path', x.avatar_path, 'bio', x.bio, 'job_search', x.job_search, 'city', x.city,
        'status', x.status, 'created_at', x.created_at
      )
      from public.profiles x
      where x.id = p_id
    )
    when 'offer' then (
      select jsonb_build_object(
        'type', 'offer', 'id', x.id, 'author_id', x.author_id, 'author_username', a.username,
        'contract', x.contract, 'title', x.title, 'company', x.company, 'city', x.city,
        'salary', x.salary, 'url', x.url, 'description', x.description, 'contact', x.contact,
        'created_at', x.created_at, 'expires_at', x.expires_at
      )
      from public.job_offers x join public.profiles a on a.id = x.author_id
      where x.id = p_id
    )
    when 'community' then (
      select jsonb_build_object(
        'type', 'community', 'id', x.id, 'slug', x.slug, 'name', x.name,
        'description', x.description, 'visibility', x.visibility, 'owner_id', x.owner_id,
        'avatar_path', x.avatar_path, 'created_at', x.created_at
      )
      from public.communities x
      where x.id = p_id
    )
  end
$$;

-- -----------------------------------------------------------------------------
-- Interne : notifications et limites de débit
-- -----------------------------------------------------------------------------

-- Crée une notification (ignorée si destinataire = acteur ou blocage entre eux).
create or replace function private.notify(
  p_user uuid,
  p_actor uuid,
  p_type public.notification_type,
  p_entity uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_user = p_actor then
    return;
  end if;
  if p_actor is not null and exists (
    select 1 from public.blocks bl
    where (bl.blocker_id = p_user and bl.blocked_id = p_actor)
       or (bl.blocker_id = p_actor and bl.blocked_id = p_user)
  ) then
    return;
  end if;
  insert into public.notifications (user_id, actor_id, type, entity_id)
  values (p_user, p_actor, p_type, p_entity);
end;
$$;

-- Lève 'rate_limited' si l'utilisateur courant a déjà fait p_max fois p_action
-- dans la fenêtre p_window. Sans utilisateur (service_role, migrations) : aucune limite.
create or replace function private.rate_limit_check(p_action text, p_max integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    return;
  end if;
  -- Sérialise les requêtes concurrentes d'un même utilisateur pour la même action.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_action, 0));
  select count(*) into v_count
  from private.rate_limit_events e
  where e.user_id = v_uid
    and e.action = p_action
    and e.created_at > now() - p_window;
  if v_count >= p_max then
    raise exception 'rate_limited'
      using hint = format('Limite atteinte pour "%s" : %s par %s.', p_action, p_max, p_window);
  end if;
end;
$$;

-- Enregistre une occurrence de p_action pour l'utilisateur courant.
create or replace function private.rate_limit_record(p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;
  -- Ménage : les fenêtres les plus longues font 1 jour.
  delete from private.rate_limit_events e
  where e.user_id = v_uid and e.action = p_action and e.created_at < now() - interval '25 hours';
  insert into private.rate_limit_events (user_id, action) values (v_uid, p_action);
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC : amis et blocages
-- -----------------------------------------------------------------------------

-- Accepte (accept = true) ou refuse (accept = false, la demande est supprimée)
-- une demande reçue. Erreurs : not_authenticated, not_found.
create or replace function public.respond_friend_request(request uuid, accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.friendships%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_row
  from public.friendships f
  where f.id = respond_friend_request.request
  for update;

  if not found or v_row.addressee_id <> v_uid or v_row.status <> 'pending' then
    raise exception 'not_found';
  end if;

  if accept then
    if public.is_blocked_between(v_row.requester_id, v_uid) then
      raise exception 'not_found';
    end if;
    update public.friendships
    set status = 'accepted', responded_at = now()
    where id = v_row.id;
  else
    delete from public.friendships where id = v_row.id;
  end if;
end;
$$;

-- Bloque un membre (idempotent). Supprime l'amitié / les demandes entre vous (trigger).
-- Erreurs : not_authenticated, invalid_target, not_found.
create or replace function public.block_user(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if target is null or target = v_uid then
    raise exception 'invalid_target';
  end if;
  if not exists (select 1 from public.profiles p where p.id = target) then
    raise exception 'not_found';
  end if;
  insert into public.blocks (blocker_id, blocked_id)
  values (v_uid, target)
  on conflict do nothing;
end;
$$;

-- Débloque un membre (idempotent). Erreur : not_authenticated.
create or replace function public.unblock_user(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  delete from public.blocks b where b.blocker_id = v_uid and b.blocked_id = target;
end;
$$;

-- Disponibilité d'un pseudo (format + unicité, y compris comptes non finalisés).
create or replace function public.username_available(name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and coalesce(username_available.name ~ '^[a-z0-9_]{3,20}$', false)
    and not exists (
      select 1 from public.profiles p
      where p.username = username_available.name and p.id <> auth.uid()
    )
$$;

-- -----------------------------------------------------------------------------
-- RPC : communautés
-- -----------------------------------------------------------------------------

-- Crée une communauté ; le créateur en devient owner (membre actif).
-- Erreurs : not_authenticated, not_onboarded, slug_taken, rate_limited,
--           violations de contraintes (format du slug, longueurs).
create or replace function public.create_community(
  slug text,
  name text,
  description text default '',
  visibility public.community_visibility default 'public'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  perform private.assert_active_user();

  begin
    insert into public.communities (slug, name, description, visibility, owner_id)
    values (
      lower(btrim(create_community.slug)),
      btrim(create_community.name),
      coalesce(btrim(create_community.description), ''),
      coalesce(create_community.visibility, 'public'),
      v_uid
    )
    returning id into v_id;
  exception
    when unique_violation then
      raise exception 'slug_taken';
  end;

  insert into public.community_members (community_id, user_id, role, status)
  values (v_id, v_uid, 'owner', 'active');

  return v_id;
end;
$$;

-- Rejoint une communauté : publique => 'active', privée => 'pending' (demande
-- notifiée aux owner/admin). Idempotent : renvoie le statut existant.
-- Erreurs : not_authenticated, not_onboarded, not_found, rate_limited.
create or replace function public.join_community(cid uuid)
returns public.membership_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_visibility public.community_visibility;
  v_status public.membership_status;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  perform private.assert_active_user();

  select c.visibility into v_visibility from public.communities c where c.id = cid;
  if not found then
    raise exception 'not_found';
  end if;

  select m.status into v_status
  from public.community_members m
  where m.community_id = cid and m.user_id = v_uid;
  if found then
    return v_status;
  end if;

  perform private.rate_limit_check('community_join', 30, interval '1 hour');
  perform private.rate_limit_record('community_join');

  v_status := case when v_visibility = 'public' then 'active' else 'pending' end;
  insert into public.community_members (community_id, user_id, role, status)
  values (cid, v_uid, 'member', v_status);

  return v_status;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC : messagerie
-- -----------------------------------------------------------------------------

-- Renvoie (ou crée) la conversation 1:1 avec other_user. Uniquement entre amis
-- non bloqués. Si l'un des deux avait quitté la conversation, il y est réintégré.
-- Erreurs : not_authenticated, not_onboarded, invalid_target, not_friends.
create or replace function public.get_or_create_dm(other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  perform private.assert_active_user();
  if other_user is null or other_user = v_uid then
    raise exception 'invalid_target';
  end if;
  -- Un blocage supprime l'amitié : not_friends couvre aussi ce cas sans le révéler.
  if not coalesce(public.are_friends(v_uid, other_user), false)
     or coalesce(public.is_blocked_between(v_uid, other_user), true) then
    raise exception 'not_friends';
  end if;

  v_key := least(v_uid, other_user)::text || ':' || greatest(v_uid, other_user)::text;

  insert into public.conversations (is_group, created_by, dm_key)
  values (false, v_uid, v_key)
  on conflict (dm_key) do nothing
  returning id into v_id;

  if v_id is null then
    select c.id into v_id from public.conversations c where c.dm_key = v_key;
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_id, v_uid, 'member'), (v_id, other_user, 'member')
  on conflict do nothing;

  return v_id;
end;
$$;

-- Crée un groupe de discussion avec des AMIS du créateur (2 à 49 autres membres).
-- Le créateur est admin. Erreurs : not_authenticated, not_onboarded,
-- invalid_members, not_friends, rate_limited.
create or replace function public.create_group_chat(title text, member_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_members uuid[];
  v_member uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  perform private.assert_active_user();

  select coalesce(array_agg(distinct m), '{}')
  into v_members
  from unnest(coalesce(member_ids, '{}')) as m
  where m is not null and m <> v_uid;

  if cardinality(v_members) < 2 or cardinality(v_members) > 49 then
    raise exception 'invalid_members';
  end if;

  foreach v_member in array v_members loop
    if not coalesce(public.are_friends(v_uid, v_member), false)
       or coalesce(public.is_blocked_between(v_uid, v_member), true) then
      raise exception 'not_friends';
    end if;
  end loop;

  perform private.rate_limit_check('group_chat', 20, interval '1 day');
  perform private.rate_limit_record('group_chat');

  insert into public.conversations (is_group, title, created_by)
  values (true, nullif(btrim(create_group_chat.title), ''), v_uid)
  returning id into v_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_id, v_uid, 'admin');

  insert into public.conversation_members (conversation_id, user_id, role)
  select v_id, m, 'member' from unnest(v_members) as m;

  return v_id;
end;
$$;

-- Ajoute des amis (de l'appelant) à un groupe dont il est membre (max 50 membres).
-- Les personnes déjà membres sont ignorées.
-- Erreurs : not_authenticated, invalid_conversation, invalid_members,
--           not_friends, too_many_members.
create or replace function public.add_group_chat_members(conversation uuid, member_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_members uuid[];
  v_member uuid;
  v_total integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  perform private.assert_active_user();

  if not exists (
    select 1
    from public.conversations c
    join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = v_uid
    where c.id = add_group_chat_members.conversation and c.is_group
  ) then
    raise exception 'invalid_conversation';
  end if;

  -- Verrouille la conversation pour un comptage fiable des membres.
  perform 1 from public.conversations c where c.id = add_group_chat_members.conversation for update;

  select coalesce(array_agg(distinct m), '{}')
  into v_members
  from unnest(coalesce(member_ids, '{}')) as m
  where m is not null
    and m <> v_uid
    and not exists (
      select 1 from public.conversation_members cm
      where cm.conversation_id = add_group_chat_members.conversation and cm.user_id = m
    );

  if cardinality(v_members) = 0 then
    raise exception 'invalid_members';
  end if;

  foreach v_member in array v_members loop
    if not coalesce(public.are_friends(v_uid, v_member), false)
       or coalesce(public.is_blocked_between(v_uid, v_member), true) then
      raise exception 'not_friends';
    end if;
  end loop;

  select count(*) into v_total
  from public.conversation_members cm
  where cm.conversation_id = add_group_chat_members.conversation;

  if v_total + cardinality(v_members) > 50 then
    raise exception 'too_many_members';
  end if;

  insert into public.conversation_members (conversation_id, user_id, role)
  select add_group_chat_members.conversation, m, 'member' from unnest(v_members) as m;
end;
$$;

-- Quitte une conversation (1:1 ou groupe). Un trigger promeut un nouvel admin si
-- besoin et supprime la conversation quand plus personne n'y est.
-- Erreurs : not_authenticated, not_found.
create or replace function public.leave_conversation(conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  delete from public.conversation_members cm
  where cm.conversation_id = leave_conversation.conversation and cm.user_id = v_uid;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- Marque la conversation comme lue (last_read_at = now()). Erreurs : not_authenticated, not_found.
create or replace function public.mark_conversation_read(conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  update public.conversation_members cm
  set last_read_at = now()
  where cm.conversation_id = mark_conversation_read.conversation and cm.user_id = v_uid;
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC : fil
-- -----------------------------------------------------------------------------

-- Page du fil principal (posts hors communautés), du plus récent au plus ancien.
-- SECURITY INVOKER : la RLS de `posts` s'applique (seuls les posts visibles).
--   before       : curseur = created_at du dernier post affiché (null = début) ;
--   max          : taille de page, bornée à [1, 50] (défaut 20) ;
--   only_friends : uniquement les posts de mes amis (et les miens) ;
--   before_id    : (recommandé) id du dernier post affiché : pagination exacte même
--                  si plusieurs posts ont le même created_at.
create or replace function public.feed_page(
  before timestamptz default null,
  max integer default 20,
  only_friends boolean default false,
  before_id uuid default null,
  category public.post_category default null
)
returns setof public.posts
language sql
stable
security invoker
set search_path = ''
as $$
  select p.*
  from public.posts p
  where p.community_id is null
    and (
      feed_page.before is null
      or p.created_at < feed_page.before
      or (feed_page.before_id is not null and p.created_at = feed_page.before and p.id < feed_page.before_id)
    )
    and (
      not coalesce(feed_page.only_friends, false)
      or p.author_id = auth.uid()
      or coalesce(public.are_friends(p.author_id, auth.uid()), false)
    )
    and (feed_page.category is null or p.category = feed_page.category)
  order by p.created_at desc, p.id desc
  limit least(greatest(coalesce(feed_page.max, 20), 1), 50)
$$;

-- Membres que J'AI bloqués (jamais ceux qui m'ont bloqué), avec de quoi les afficher :
-- la RLS cache le profil d'un membre bloqué, y compris à celui qui l'a bloqué.
create or replace function public.my_blocked_members()
returns table (blocked_id uuid, username text, display_name text, avatar_path text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  return query
  select b.blocked_id, p.username::text, p.display_name::text, p.avatar_path::text, b.created_at
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = v_uid
  order by b.created_at desc, b.blocked_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPC : RGPD
-- -----------------------------------------------------------------------------

-- Export JSON de toutes les données de l'utilisateur courant (portabilité RGPD).
-- Uniquement les données de auth.uid() ; utilisable même suspendu. Pour protéger les
-- tiers (art. 15 §4 RGPD), n'y figurent ni les signalements qui visent l'utilisateur,
-- ni les classements sans suite, ni l'identité des modérateurs.
-- (La suppression du compte passe par l'API admin côté serveur : auth.admin.deleteUser,
-- qui supprime toutes les lignes en cascade ; les fichiers Storage sont à supprimer
-- via l'API Storage.)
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

-- -----------------------------------------------------------------------------
-- RPC : modération
-- -----------------------------------------------------------------------------

-- Gel (legal_hold) des décisions demandées : lisible par les modérateurs uniquement (la
-- colonne n'est pas accordée aux membres, pour ne pas révéler une procédure à la personne
-- visée). Erreur : forbidden (membre non modérateur).
create or replace function public.moderation_action_holds(action_ids uuid[])
returns table (id uuid, legal_hold boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_moderator() then
    raise exception 'forbidden';
  end if;
  return query
    select a.id, a.legal_hold
    from public.moderation_actions a
    where a.id = any (action_ids);
end;
$$;
