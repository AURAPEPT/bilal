-- =============================================================================
-- Entre-Deux — 3/5 : triggers
--   * création du profil à l'inscription ;
--   * gardes sur les colonnes / transitions interdites ;
--   * notifications ;
--   * compteurs dénormalisés ;
--   * limites de débit (erreur 'rate_limited') ;
--   * nettoyage (blocage => fin d'amitié, communautés/conversations vides…).
-- Toutes les fonctions de triggers vivent dans le schéma `private` (non exposé).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Inscription : auth.users -> public.profiles
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_username text;
  v_display text;
begin
  -- Pseudo provisoire unique (l'onboarding le fera choisir) : u_ + 12 caractères hexadécimaux.
  v_username := 'u_' || substr(replace(new.id::text, '-', ''), 1, 12);
  while exists (select 1 from public.profiles p where p.username = v_username) loop
    v_username := 'u_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  end loop;

  -- Nom affiché provisoire : nom fourni par Google/Apple, jamais l'adresse e-mail.
  v_display := regexp_replace(
    coalesce(v_meta ->> 'full_name', v_meta ->> 'name', ''),
    '[[:cntrl:]]', ' ', 'g'
  );
  v_display := btrim(left(btrim(v_display), 50));
  if v_display = '' then
    v_display := 'Nouveau membre';
  end if;

  insert into public.profiles (id, username, display_name)
  values (new.id, v_username, v_display)
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Comptes créés avant cette migration (projet existant) : profil provisoire.
insert into public.profiles (id, username, display_name)
select u.id, 'u_' || substr(replace(u.id::text, '-', ''), 1, 12), 'Nouveau membre'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Limites de débit génériques
--   enforce_rate_limit('<action>', '<max>', '<fenêtre>' [, '<max>', '<fenêtre>' …])
-- -----------------------------------------------------------------------------
create or replace function private.enforce_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  i integer := 1;
begin
  while i + 1 < tg_nargs loop
    perform private.rate_limit_check(tg_argv[0], tg_argv[i]::integer, tg_argv[i + 1]::interval);
    i := i + 2;
  end loop;
  perform private.rate_limit_record(tg_argv[0]);
  return new;
end;
$$;

create trigger posts_rate_limit before insert on public.posts
  for each row execute function private.enforce_rate_limit('post', '5', '1 minute', '50', '1 day');
create trigger comments_rate_limit before insert on public.comments
  for each row execute function private.enforce_rate_limit('comment', '20', '1 minute');
create trigger messages_rate_limit before insert on public.messages
  for each row execute function private.enforce_rate_limit('message', '30', '1 minute');
create trigger friendships_rate_limit before insert on public.friendships
  for each row execute function private.enforce_rate_limit('friend_request', '30', '1 hour');
create trigger job_offers_rate_limit before insert on public.job_offers
  for each row execute function private.enforce_rate_limit('offer', '10', '1 day');
create trigger reports_rate_limit before insert on public.reports
  for each row execute function private.enforce_rate_limit('report', '20', '1 day');
create trigger communities_rate_limit before insert on public.communities
  for each row execute function private.enforce_rate_limit('community', '3', '1 day');
-- Hors cahier des charges, contre le spam de notifications (like/unlike en boucle).
create trigger post_likes_rate_limit before insert on public.post_likes
  for each row execute function private.enforce_rate_limit('like', '60', '1 minute');

-- -----------------------------------------------------------------------------
-- profiles : horodatages gérés par le serveur ; CGU, âge et onboarding définitifs ;
-- suspension non modifiable par l'utilisateur
-- -----------------------------------------------------------------------------
create or replace function private.profiles_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();

  if old.terms_accepted_at is not null then
    new.terms_accepted_at := old.terms_accepted_at;
  elsif new.terms_accepted_at is not null then
    new.terms_accepted_at := now();
  end if;

  if old.age_attested_at is not null then
    new.age_attested_at := old.age_attested_at;
  elsif new.age_attested_at is not null then
    new.age_attested_at := now();
  end if;

  if old.onboarded_at is not null then
    new.onboarded_at := old.onboarded_at;
  elsif new.onboarded_at is not null then
    new.onboarded_at := now();
  end if;

  -- Seules la modération (trigger de moderation_actions) et le service_role
  -- (sans utilisateur) peuvent changer la suspension.
  if pg_trigger_depth() = 1 and auth.uid() is not null then
    new.suspended_until := old.suspended_until;
  end if;

  return new;
end;
$$;

create trigger profiles_before_update
  before update on public.profiles
  for each row execute function private.profiles_before_update();

-- Suppression de compte (auth.users -> profiles en cascade) : purge du journal
-- technique des limites de débit (aucune clé étrangère vers profiles).
create or replace function private.profiles_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.rate_limit_events e where e.user_id = old.id;
  return null;
end;
$$;

create trigger profiles_after_delete
  after delete on public.profiles
  for each row execute function private.profiles_after_delete();

-- -----------------------------------------------------------------------------
-- friendships
-- -----------------------------------------------------------------------------
create or replace function private.friendships_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.friendships%rowtype;
begin
  -- Ne rien révéler sur des paires dont l'appelant ne fait pas partie (la RLS refusera).
  if auth.uid() is not null and new.requester_id is distinct from auth.uid() then
    return new;
  end if;
  if new.requester_id = new.addressee_id then
    raise exception 'invalid_target';
  end if;

  select * into v_existing
  from public.friendships f
  where least(f.requester_id, f.addressee_id) = least(new.requester_id, new.addressee_id)
    and greatest(f.requester_id, f.addressee_id) = greatest(new.requester_id, new.addressee_id);

  if found then
    if v_existing.status = 'accepted' then
      raise exception 'already_friends';
    elsif v_existing.requester_id = new.requester_id then
      raise exception 'already_requested';
    else
      -- L'autre personne t'a déjà envoyé une demande : accepte-la plutôt.
      raise exception 'request_pending';
    end if;
  end if;

  return new;
end;
$$;

create trigger friendships_before_insert
  before insert on public.friendships
  for each row execute function private.friendships_before_insert();

create or replace function private.friendships_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'pending' then
    perform private.notify(new.addressee_id, new.requester_id, 'friend_request', new.id);
  end if;
  return null;
end;
$$;

create trigger friendships_after_insert
  after insert on public.friendships
  for each row execute function private.friendships_after_insert();

create or replace function private.friendships_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status <> 'accepted' then
    delete from public.notifications n
    where n.type = 'friend_request' and n.entity_id = new.id;
    perform private.notify(new.requester_id, new.addressee_id, 'friend_accepted', new.id);
  end if;
  return null;
end;
$$;

create trigger friendships_after_update
  after update on public.friendships
  for each row execute function private.friendships_after_update();

create or replace function private.friendships_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.entity_id = old.id and n.type in ('friend_request', 'friend_accepted');
  return null;
end;
$$;

create trigger friendships_after_delete
  after delete on public.friendships
  for each row execute function private.friendships_after_delete();

-- -----------------------------------------------------------------------------
-- blocks : bloquer met fin à l'amitié et aux demandes en cours
-- -----------------------------------------------------------------------------
create or replace function private.blocks_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships f
  where least(f.requester_id, f.addressee_id) = least(new.blocker_id, new.blocked_id)
    and greatest(f.requester_id, f.addressee_id) = greatest(new.blocker_id, new.blocked_id);
  return null;
end;
$$;

create trigger blocks_after_insert
  after insert on public.blocks
  for each row execute function private.blocks_after_insert();

-- -----------------------------------------------------------------------------
-- posts
-- -----------------------------------------------------------------------------
create or replace function private.posts_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.body, new.category, new.visibility) is distinct from (old.body, old.category, old.visibility) then
    new.edited_at := now();
  end if;
  return new;
end;
$$;

create trigger posts_before_update
  before update on public.posts
  for each row execute function private.posts_before_update();

create or replace function private.posts_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.entity_id = old.id and n.type in ('post_like', 'post_comment');
  return null;
end;
$$;

create trigger posts_after_delete
  after delete on public.posts
  for each row execute function private.posts_after_delete();

-- post_media : jusqu'à 4 photos (positions 0–3) OU une seule vidéo.
create or replace function private.post_media_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Pas l'auteur du post : on laisse la RLS refuser sans rien révéler.
  if auth.uid() is not null and not exists (
    select 1 from public.posts p where p.id = new.post_id and p.author_id = auth.uid()
  ) then
    return new;
  end if;

  if new.kind = 'video' then
    if exists (select 1 from public.post_media m where m.post_id = new.post_id) then
      raise exception 'invalid_media' using hint = 'Une vidéo doit être le seul média du post.';
    end if;
  elsif exists (select 1 from public.post_media m where m.post_id = new.post_id and m.kind = 'video') then
    raise exception 'invalid_media' using hint = 'Une vidéo doit être le seul média du post.';
  end if;

  return new;
end;
$$;

create trigger post_media_before_insert
  before insert on public.post_media
  for each row execute function private.post_media_before_insert();

-- post_likes : compteur + notification
create or replace function private.post_likes_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
begin
  update public.posts p
  set like_count = p.like_count + 1
  where p.id = new.post_id
  returning p.author_id into v_author;

  perform private.notify(v_author, new.user_id, 'post_like', new.post_id);
  return null;
end;
$$;

create trigger post_likes_after_insert
  after insert on public.post_likes
  for each row execute function private.post_likes_after_insert();

create or replace function private.post_likes_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.posts p
  set like_count = greatest(p.like_count - 1, 0)
  where p.id = old.post_id;

  delete from public.notifications n
  where n.type = 'post_like' and n.actor_id = old.user_id and n.entity_id = old.post_id;
  return null;
end;
$$;

create trigger post_likes_after_delete
  after delete on public.post_likes
  for each row execute function private.post_likes_after_delete();

-- comments : compteur + notification
create or replace function private.comments_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
begin
  update public.posts p
  set comment_count = p.comment_count + 1
  where p.id = new.post_id
  returning p.author_id into v_author;

  perform private.notify(v_author, new.author_id, 'post_comment', new.post_id);
  return null;
end;
$$;

create trigger comments_after_insert
  after insert on public.comments
  for each row execute function private.comments_after_insert();

create or replace function private.comments_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.posts p
  set comment_count = greatest(p.comment_count - 1, 0)
  where p.id = old.post_id;
  return null;
end;
$$;

create trigger comments_after_delete
  after delete on public.comments
  for each row execute function private.comments_after_delete();

-- -----------------------------------------------------------------------------
-- Offres et « intéressé·e »
-- -----------------------------------------------------------------------------
create or replace function private.offer_interests_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_author uuid;
begin
  update public.job_offers o
  set interest_count = o.interest_count + 1
  where o.id = new.offer_id
  returning o.author_id into v_author;

  perform private.notify(v_author, new.user_id, 'offer_interest', new.offer_id);
  return null;
end;
$$;

create trigger offer_interests_after_insert
  after insert on public.offer_interests
  for each row execute function private.offer_interests_after_insert();

create or replace function private.offer_interests_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.job_offers o
  set interest_count = greatest(o.interest_count - 1, 0)
  where o.id = old.offer_id;

  delete from public.notifications n
  where n.type = 'offer_interest' and n.actor_id = old.user_id and n.entity_id = old.offer_id;
  return null;
end;
$$;

create trigger offer_interests_after_delete
  after delete on public.offer_interests
  for each row execute function private.offer_interests_after_delete();

create or replace function private.job_offers_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n where n.entity_id = old.id and n.type = 'offer_interest';
  return null;
end;
$$;

create trigger job_offers_after_delete
  after delete on public.job_offers
  for each row execute function private.job_offers_after_delete();

-- -----------------------------------------------------------------------------
-- Communautés
-- -----------------------------------------------------------------------------

-- Transitions autorisées sur community_members (en plus de la RLS) :
--   * statut : pending -> active, par un owner/admin ;
--   * rôle   : member <-> admin, par l'owner, jamais sur lui-même ;
--   * aucune autre colonne.
-- Les mises à jour internes (déclenchées par un autre trigger) passent.
create or replace function private.community_members_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.community_role;
begin
  if new.community_id is distinct from old.community_id or new.user_id is distinct from old.user_id then
    raise exception 'forbidden';
  end if;
  new.created_at := old.created_at;

  if pg_trigger_depth() > 1 or auth.uid() is null then
    return new;
  end if;

  v_actor_role := public.my_community_role(new.community_id);

  if new.status is distinct from old.status then
    if not (old.status = 'pending' and new.status = 'active' and v_actor_role in ('owner', 'admin')) then
      raise exception 'forbidden';
    end if;
  end if;

  if new.role is distinct from old.role then
    if not (
      v_actor_role = 'owner'
      and new.user_id <> auth.uid()
      and old.role in ('admin', 'member')
      and new.role in ('admin', 'member')
      and new.status = 'active'
    ) then
      raise exception 'forbidden';
    end if;
  end if;

  return new;
end;
$$;

create trigger community_members_before_update
  before update on public.community_members
  for each row execute function private.community_members_before_update();

create or replace function private.community_members_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' then
    update public.communities c set member_count = c.member_count + 1 where c.id = new.community_id;
  else
    -- Demande d'adhésion : prévenir les owner/admin.
    perform private.notify(m.user_id, new.user_id, 'community_request', new.community_id)
    from public.community_members m
    where m.community_id = new.community_id
      and m.status = 'active'
      and m.role in ('owner', 'admin');
  end if;
  return null;
end;
$$;

create trigger community_members_after_insert
  after insert on public.community_members
  for each row execute function private.community_members_after_insert();

create or replace function private.community_members_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'active' then
    update public.communities c set member_count = c.member_count + 1 where c.id = new.community_id;
    delete from public.notifications n
    where n.type = 'community_request' and n.actor_id = new.user_id and n.entity_id = new.community_id;
    perform private.notify(new.user_id, auth.uid(), 'community_approved', new.community_id);
  elsif old.status = 'active' and new.status = 'pending' then
    update public.communities c set member_count = greatest(c.member_count - 1, 0) where c.id = new.community_id;
  end if;
  return null;
end;
$$;

create trigger community_members_after_update
  after update on public.community_members
  for each row execute function private.community_members_after_update();

-- Le dernier owner qui part transmet la propriété (plus ancien admin, sinon plus
-- ancien membre actif).
create or replace function private.community_members_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_heir uuid;
begin
  if old.role = 'owner'
     and old.status = 'active'
     and exists (select 1 from public.communities c where c.id = old.community_id)
     and not exists (
       select 1 from public.community_members m
       where m.community_id = old.community_id
         and m.user_id <> old.user_id
         and m.role = 'owner'
         and m.status = 'active'
     )
  then
    select m.user_id into v_heir
    from public.community_members m
    where m.community_id = old.community_id
      and m.user_id <> old.user_id
      and m.status = 'active'
    order by (m.role = 'admin') desc, m.created_at asc, m.user_id
    limit 1;

    if v_heir is not null then
      update public.community_members m
      set role = 'owner'
      where m.community_id = old.community_id and m.user_id = v_heir;
      update public.communities c set owner_id = v_heir where c.id = old.community_id;
    end if;
  end if;
  return old;
end;
$$;

create trigger community_members_before_delete
  before delete on public.community_members
  for each row execute function private.community_members_before_delete();

create or replace function private.community_members_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' then
    update public.communities c
    set member_count = greatest(c.member_count - 1, 0)
    where c.id = old.community_id;

    -- Plus aucun membre actif : la communauté disparaît (avec ses posts).
    if not exists (
      select 1 from public.community_members m
      where m.community_id = old.community_id and m.status = 'active'
    ) then
      delete from public.communities c where c.id = old.community_id;
    end if;
  else
    -- Demande refusée ou annulée.
    delete from public.notifications n
    where n.type = 'community_request' and n.actor_id = old.user_id and n.entity_id = old.community_id;
  end if;
  return null;
end;
$$;

create trigger community_members_after_delete
  after delete on public.community_members
  for each row execute function private.community_members_after_delete();

-- Une communauté privée qui devient publique accepte les demandes en attente.
create or replace function private.communities_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.visibility = 'private' and new.visibility = 'public' then
    update public.community_members m
    set status = 'active'
    where m.community_id = new.id and m.status = 'pending';
  end if;
  return null;
end;
$$;

create trigger communities_after_update
  after update on public.communities
  for each row execute function private.communities_after_update();

create or replace function private.communities_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n
  where n.entity_id = old.id and n.type in ('community_request', 'community_approved');
  return null;
end;
$$;

create trigger communities_after_delete
  after delete on public.communities
  for each row execute function private.communities_after_delete();

-- -----------------------------------------------------------------------------
-- Messagerie
-- -----------------------------------------------------------------------------
create or replace function private.conversation_members_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.conversations c where c.id = new.conversation_id and c.is_group) then
    perform private.notify(new.user_id, auth.uid(), 'conversation_added', new.conversation_id);
  end if;
  return null;
end;
$$;

create trigger conversation_members_after_insert
  after insert on public.conversation_members
  for each row execute function private.conversation_members_after_insert();

-- Départ d'un membre : promotion d'un admin si besoin, suppression de la
-- conversation quand elle est vide.
create or replace function private.conversation_members_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_group boolean;
begin
  delete from public.notifications n
  where n.user_id = old.user_id and n.type = 'conversation_added' and n.entity_id = old.conversation_id;

  select c.is_group into v_is_group from public.conversations c where c.id = old.conversation_id;
  if not found then
    return null;
  end if;

  if not exists (select 1 from public.conversation_members m where m.conversation_id = old.conversation_id) then
    delete from public.conversations c where c.id = old.conversation_id;
  elsif v_is_group and not exists (
    select 1 from public.conversation_members m
    where m.conversation_id = old.conversation_id and m.role = 'admin'
  ) then
    update public.conversation_members m
    set role = 'admin'
    where m.conversation_id = old.conversation_id
      and m.user_id = (
        select m2.user_id
        from public.conversation_members m2
        where m2.conversation_id = old.conversation_id
        order by m2.created_at, m2.user_id
        limit 1
      );
  end if;
  return null;
end;
$$;

create trigger conversation_members_after_delete
  after delete on public.conversation_members
  for each row execute function private.conversation_members_after_delete();

create or replace function private.conversations_after_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications n where n.entity_id = old.id and n.type = 'conversation_added';
  return null;
end;
$$;

create trigger conversations_after_delete
  after delete on public.conversations
  for each row execute function private.conversations_after_delete();

-- Nouveau message : last_message_at, l'expéditeur a « lu » sa conversation, et en
-- 1:1 l'autre participant est réintégré s'il avait quitté la conversation.
create or replace function private.messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_group boolean;
  v_dm_key text;
  v_other uuid;
begin
  update public.conversations c
  set last_message_at = greatest(coalesce(c.last_message_at, new.created_at), new.created_at)
  where c.id = new.conversation_id
  returning c.is_group, c.dm_key into v_is_group, v_dm_key;

  update public.conversation_members m
  set last_read_at = greatest(coalesce(m.last_read_at, new.created_at), new.created_at)
  where m.conversation_id = new.conversation_id and m.user_id = new.sender_id;

  if not v_is_group then
    v_other := private.dm_other(v_dm_key, new.sender_id);
    if v_other is not null and exists (select 1 from public.profiles p where p.id = v_other) then
      insert into public.conversation_members (conversation_id, user_id, role)
      values (new.conversation_id, v_other, 'member')
      on conflict do nothing;
    end if;
  end if;
  return null;
end;
$$;

create trigger messages_after_insert
  after insert on public.messages
  for each row execute function private.messages_after_insert();

-- -----------------------------------------------------------------------------
-- Modération : signalements
-- -----------------------------------------------------------------------------

-- Copie du contenu visé (non falsifiable), vérification que le signaleur peut le voir,
-- champs de traitement remis à zéro.
create or replace function private.reports_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  -- Signalement au nom d'un autre : la RLS refusera, sans rien révéler.
  if v_uid is not null and new.reporter_id is distinct from v_uid then
    return new;
  end if;
  if v_uid is not null and not private.can_report(new.target_type, new.target_id) then
    raise exception 'not_found';
  end if;

  new.target_user_id := private.content_owner(new.target_type, new.target_id);
  if v_uid is not null and new.target_user_id = v_uid then
    raise exception 'invalid_target';
  end if;

  new.content_snapshot := private.content_snapshot(new.target_type, new.target_id);
  if new.content_snapshot is null then
    raise exception 'not_found';
  end if;

  new.status := 'open';
  new.resolved_by := null;
  new.resolved_at := null;
  new.resolution_note := null;
  new.created_at := now();
  return new;
end;
$$;

create trigger reports_before_insert
  before insert on public.reports
  for each row execute function private.reports_before_insert();

-- La preuve (copie, cible, signaleur) est immuable, même pour le service_role.
create or replace function private.reports_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.id := old.id;
  new.target_type := old.target_type;
  new.target_id := old.target_id;
  new.content_snapshot := old.content_snapshot;
  new.created_at := old.created_at;
  -- reporter_id / target_user_id : seule la mise à null (suppression de compte) est permise.
  if new.reporter_id is not null then
    new.reporter_id := old.reporter_id;
  end if;
  if new.target_user_id is not null then
    new.target_user_id := old.target_user_id;
  end if;
  if new.status <> 'open' and old.status = 'open' and new.resolved_at is null then
    new.resolved_at := now();
  end if;
  -- Transmission aux autorités : jamais datée dans le futur.
  if new.authorities_notified_at > now() then
    new.authorities_notified_at := now();
  end if;
  return new;
end;
$$;

create trigger reports_before_update
  before update on public.reports
  for each row execute function private.reports_before_update();

-- Le signaleur est prévenu de la décision (art. 16 §5 DSA).
create or replace function private.reports_after_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'open' and new.status <> 'open' then
    perform private.notify(new.reporter_id, null, 'report_resolved', new.id);
  end if;
  return null;
end;
$$;

create trigger reports_after_update
  after update on public.reports
  for each row execute function private.reports_after_update();

-- -----------------------------------------------------------------------------
-- Modération : décisions (insérer = appliquer)
-- -----------------------------------------------------------------------------

-- Vérifie la décision, déduit la personne concernée, fige une copie du contenu.
create or replace function private.moderation_actions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null then
    -- Non-modérateur ou moderator_id usurpé : la RLS refusera, sans rien révéler.
    if new.moderator_id is distinct from v_uid or not public.is_moderator() then
      return new;
    end if;
  elsif new.moderator_id is null or not exists (
    select 1
    from public.moderators m
    join public.profiles p on p.id = m.user_id
    where m.user_id = new.moderator_id
      and (p.suspended_until is null or p.suspended_until <= now())
  ) then
    -- service_role : le modérateur doit être nommé explicitement, et en être un (non suspendu).
    raise exception 'invalid_moderator';
  end if;

  if new.report_id is not null and not exists (
    select 1 from public.reports r
    where r.id = new.report_id and r.target_type = new.target_type and r.target_id = new.target_id
  ) then
    raise exception 'invalid_report';
  end if;

  new.created_at := now();
  new.content_snapshot := private.content_snapshot(new.target_type, new.target_id);
  -- Personne concernée : auteur du contenu, sinon (contenu déjà supprimé) celle des signalements.
  new.target_user_id := coalesce(
    private.content_owner(new.target_type, new.target_id),
    (
      select r.target_user_id
      from public.reports r
      where r.target_type = new.target_type and r.target_id = new.target_id and r.target_user_id is not null
      order by r.created_at desc
      limit 1
    )
  );

  if new.action = 'content_removed' then
    if new.content_snapshot is null then
      raise exception 'not_found';
    end if;
  elsif new.action = 'account_suspended' then
    if new.target_user_id is null then
      raise exception 'not_found';
    end if;
    if new.suspended_until <= now() then
      raise exception 'invalid_suspension';
    end if;
  elsif new.action in ('warning', 'suspension_lifted') then
    if new.target_user_id is null then
      raise exception 'not_found';
    end if;
  elsif new.action = 'report_dismissed' then
    if not exists (
      select 1 from public.reports r
      where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open'
    ) then
      raise exception 'not_found';
    end if;
  end if;

  return new;
end;
$$;

create trigger moderation_actions_before_insert
  before insert on public.moderation_actions
  for each row execute function private.moderation_actions_before_insert();

-- Applique la décision, clôt les signalements ouverts sur la cible, notifie.
create or replace function private.moderation_actions_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.action = 'content_removed' then
    case new.target_type
      when 'post' then delete from public.posts x where x.id = new.target_id;
      when 'comment' then delete from public.comments x where x.id = new.target_id;
      when 'message' then delete from public.messages x where x.id = new.target_id;
      when 'offer' then delete from public.job_offers x where x.id = new.target_id;
      when 'community' then delete from public.communities x where x.id = new.target_id;
      when 'profile' then
        -- Le compte reste ; ses champs publics sont réinitialisés.
        update public.profiles x
        set display_name = x.username, avatar_path = null, bio = null, job_search = null, city = null
        where x.id = new.target_id;
    end case;
  elsif new.action = 'account_suspended' then
    update public.profiles x set suspended_until = new.suspended_until where x.id = new.target_user_id;
  elsif new.action = 'suspension_lifted' then
    update public.profiles x set suspended_until = null where x.id = new.target_user_id;
  end if;

  if new.action <> 'suspension_lifted' then
    update public.reports r
    set status = case when new.action = 'report_dismissed' then 'dismissed' else 'actioned' end::public.report_status,
        resolved_by = new.moderator_id,
        resolved_at = now(),
        resolution_note = case when new.action = 'report_dismissed' then new.statement end
    where r.target_type = new.target_type and r.target_id = new.target_id and r.status = 'open';
  end if;

  -- Exposé des motifs à la personne concernée (art. 17 DSA), sans révéler le modérateur.
  if new.action <> 'report_dismissed' then
    perform private.notify(new.target_user_id, null, 'moderation', new.id);
  end if;
  return null;
end;
$$;

create trigger moderation_actions_after_insert
  after insert on public.moderation_actions
  for each row execute function private.moderation_actions_after_insert();

-- Journal en ajout seul : aucune modification directe, sauf le gel (legal_hold) ; les mises
-- à null des clés étrangères lors d'une suppression de compte restent possibles.
create or replace function private.moderation_actions_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Seul le gel (legal_hold) se modifie directement.
  if pg_trigger_depth() = 1 and (to_jsonb(new) - 'legal_hold') is distinct from (to_jsonb(old) - 'legal_hold') then
    raise exception 'forbidden' using hint = 'Le journal de modération est en ajout seul (seul legal_hold est modifiable).';
  end if;
  return new;
end;
$$;

create trigger moderation_actions_before_update
  before update on public.moderation_actions
  for each row execute function private.moderation_actions_before_update();

-- -----------------------------------------------------------------------------
-- Modération : notices publiques (non-membres, insertion par le serveur)
-- -----------------------------------------------------------------------------

-- Limite GLOBALE (tous expéditeurs confondus) : 300 par 24 h.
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

create trigger public_notices_before_insert
  before insert on public.public_notices
  for each row execute function private.public_notices_before_insert();

create or replace function private.public_notices_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.id := old.id;
  new.reporter_name := old.reporter_name;
  new.reporter_email := old.reporter_email;
  new.target_url := old.target_url;
  new.reason := old.reason;
  new.details := old.details;
  new.good_faith := old.good_faith;
  new.created_at := old.created_at;
  -- Date de résolution posée par le serveur.
  if new.status <> 'open' and old.status = 'open' then
    new.resolved_at := now();
  elsif new.status = 'open' then
    new.resolved_at := null;
  else
    new.resolved_at := old.resolved_at;
  end if;
  -- Accusé de réception / notification de la décision : horodatés par le serveur, une fois.
  if old.acknowledged_at is not null then
    new.acknowledged_at := old.acknowledged_at;
  elsif new.acknowledged_at is not null then
    new.acknowledged_at := now();
  end if;
  if old.decision_notified_at is not null then
    new.decision_notified_at := old.decision_notified_at;
  elsif new.decision_notified_at is not null then
    new.decision_notified_at := now();
  end if;
  -- Transmission aux autorités : jamais datée dans le futur.
  if new.authorities_notified_at > now() then
    new.authorities_notified_at := now();
  end if;
  return new;
end;
$$;

create trigger public_notices_before_update
  before update on public.public_notices
  for each row execute function private.public_notices_before_update();
