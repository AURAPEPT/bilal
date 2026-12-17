-- =============================================================================
-- Entre-Deux — 4/5 : RLS, politiques et privilèges
--
-- Principe : défense en profondeur.
--   1. anon n'a AUCUN privilège sur le schéma public (aucune lecture sans connexion) ;
--   2. authenticated n'a que les privilèges nécessaires, colonne par colonne pour
--      INSERT/UPDATE (impossible de modifier author_id, sender_id, created_at,
--      compteurs, statut d'une amitié, rôle d'un membre… : « permission denied ») ;
--   3. RLS activée sur toutes les tables, politiques explicites par opération ;
--   4. les opérations sensibles multi-tables passent par des RPC security definer.
-- `(select auth.uid())` : évalué une fois par requête (initplan) au lieu d'une fois par ligne.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- RLS partout
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.posts enable row level security;
alter table public.post_media enable row level security;
alter table public.post_likes enable row level security;
alter table public.comments enable row level security;
alter table public.job_offers enable row level security;
alter table public.offer_interests enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;
alter table public.moderators enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.public_notices enable row level security;
alter table private.rate_limit_events enable row level security;

-- -----------------------------------------------------------------------------
-- Privilèges : on repart de zéro (Supabase accorde ALL à anon/authenticated par défaut)
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

-- Objets créés plus tard par les migrations (rôle courant) : rien pour anon.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke execute on functions from public;

-- Les types énumérés restent utilisables (nécessaire aux RPC typées).
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Fonctions appelables par les membres connectés.
grant execute on function
  public.is_blocked_between(uuid, uuid),
  public.are_friends(uuid, uuid),
  public.is_community_member(uuid, uuid),
  public.is_conversation_member(uuid, uuid),
  public.my_community_role(uuid),
  public.current_user_onboarded(),
  public.is_active_user(),
  public.is_moderator(),
  public.can_view_post_row(uuid, public.post_visibility, uuid),
  public.can_view_post(uuid),
  public.can_read_post_media(text),
  public.can_read_message_media(text),
  public.can_send_message(uuid),
  public.respond_friend_request(uuid, boolean),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.username_available(text),
  public.create_community(text, text, text, public.community_visibility),
  public.join_community(uuid),
  public.get_or_create_dm(uuid),
  public.create_group_chat(text, uuid[]),
  public.add_group_chat_members(uuid, uuid[]),
  public.leave_conversation(uuid),
  public.mark_conversation_read(uuid),
  public.feed_page(timestamptz, integer, boolean, uuid, public.post_category),
  public.my_blocked_members(),
  public.export_my_data(),
  public.moderation_action_holds(uuid[])
to authenticated;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (username, display_name, avatar_path, bio, job_search, city, status, onboarded_at, terms_accepted_at, age_attested_at)
  on public.profiles to authenticated;

create policy "profiles: lecture par les membres non bloqués"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (onboarded_at is not null and not public.is_blocked_between(id, (select auth.uid())))
  );

-- Un compte suspendu ne peut plus modifier son profil (contenu public).
create policy "profiles: modification de son propre profil"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (suspended_until is null or suspended_until <= now()))
  with check (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- friendships (acceptation : RPC respond_friend_request uniquement)
-- -----------------------------------------------------------------------------
grant select, delete on public.friendships to authenticated;
grant insert (requester_id, addressee_id) on public.friendships to authenticated;

create policy "friendships: lecture par les deux personnes"
  on public.friendships for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

create policy "friendships: demande envoyée par soi, sans blocage"
  on public.friendships for insert to authenticated
  with check (
    requester_id = (select auth.uid())
    and status = 'pending'
    and responded_at is null
    and (select public.is_active_user())
    and not public.is_blocked_between(requester_id, addressee_id)
    -- Le destinataire doit être un profil visible (onboardé, non bloqué).
    and exists (select 1 from public.profiles p where p.id = addressee_id and p.onboarded_at is not null)
  );

create policy "friendships: suppression par l'une des deux personnes"
  on public.friendships for delete to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- -----------------------------------------------------------------------------
-- blocks
-- -----------------------------------------------------------------------------
grant select, delete on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;

create policy "blocks: lecture par le bloqueur"
  on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

create policy "blocks: création par le bloqueur"
  on public.blocks for insert to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "blocks: suppression par le bloqueur"
  on public.blocks for delete to authenticated
  using (blocker_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- communities (création : RPC create_community)
-- -----------------------------------------------------------------------------
grant select, delete on public.communities to authenticated;
grant update (name, description, visibility, avatar_path) on public.communities to authenticated;

create policy "communities: lecture par tous les membres connectés"
  on public.communities for select to authenticated
  using (true);

create policy "communities: modification par owner/admin"
  on public.communities for update to authenticated
  using (public.my_community_role(id) in ('owner', 'admin') and (select public.is_active_user()))
  with check (public.my_community_role(id) in ('owner', 'admin'));

create policy "communities: suppression par l'owner"
  on public.communities for delete to authenticated
  using (public.my_community_role(id) = 'owner');

-- -----------------------------------------------------------------------------
-- community_members (adhésion : RPC join_community / create_community)
-- -----------------------------------------------------------------------------
grant select, delete on public.community_members to authenticated;
grant update (role, status) on public.community_members to authenticated;

create policy "community_members: lecture par les membres actifs et soi-même"
  on public.community_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      public.is_community_member(community_id, (select auth.uid()))
      and not public.is_blocked_between(user_id, (select auth.uid()))
    )
  );

-- Transitions détaillées vérifiées par le trigger community_members_before_update.
create policy "community_members: approbation et rôles par owner/admin"
  on public.community_members for update to authenticated
  using (public.my_community_role(community_id) in ('owner', 'admin') and (select public.is_active_user()))
  with check (public.my_community_role(community_id) in ('owner', 'admin'));

create policy "community_members: quitter, ou exclure (owner/admin)"
  on public.community_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    or public.my_community_role(community_id) = 'owner'
    or (public.my_community_role(community_id) = 'admin' and role = 'member')
  );

-- -----------------------------------------------------------------------------
-- posts
-- -----------------------------------------------------------------------------
grant select, delete on public.posts to authenticated;
grant insert (id, author_id, body, category, visibility, community_id) on public.posts to authenticated;
grant update (body, category, visibility) on public.posts to authenticated;

create policy "posts: lecture selon can_view_post"
  on public.posts for select to authenticated
  using (public.can_view_post_row(author_id, visibility, community_id));

create policy "posts: publication par soi (membre actif si communauté)"
  on public.posts for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select public.is_active_user())
    and (community_id is null or public.is_community_member(community_id, (select auth.uid())))
  );

create policy "posts: modification par l'auteur"
  on public.posts for update to authenticated
  using (author_id = (select auth.uid()) and (select public.is_active_user()))
  with check (author_id = (select auth.uid()));

create policy "posts: suppression par l'auteur ou la modération"
  on public.posts for delete to authenticated
  using (
    author_id = (select auth.uid())
    or (community_id is not null and public.my_community_role(community_id) in ('owner', 'admin'))
  );

-- -----------------------------------------------------------------------------
-- post_media
-- -----------------------------------------------------------------------------
grant select, delete on public.post_media to authenticated;
grant insert (id, post_id, owner_id, path, kind, width, height, position) on public.post_media to authenticated;

create policy "post_media: lecture si le post est visible"
  on public.post_media for select to authenticated
  using (public.can_view_post(post_id));

create policy "post_media: ajout par l'auteur du post"
  on public.post_media for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (select public.is_active_user())
    and split_part(path, '/', 1) = (select auth.uid())::text
    and exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );

create policy "post_media: suppression par le propriétaire"
  on public.post_media for delete to authenticated
  using (owner_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- post_likes
-- -----------------------------------------------------------------------------
grant select, delete on public.post_likes to authenticated;
grant insert (post_id, user_id) on public.post_likes to authenticated;

create policy "post_likes: lecture si le post est visible"
  on public.post_likes for select to authenticated
  using (public.can_view_post(post_id) and not public.is_blocked_between(user_id, (select auth.uid())));

create policy "post_likes: like par soi sur un post visible"
  on public.post_likes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.is_active_user())
    and public.can_view_post(post_id)
  );

create policy "post_likes: retrait de son like"
  on public.post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- comments
-- -----------------------------------------------------------------------------
grant select, delete on public.comments to authenticated;
grant insert (id, post_id, author_id, body) on public.comments to authenticated;

create policy "comments: lecture si le post est visible et pas de blocage"
  on public.comments for select to authenticated
  using (public.can_view_post(post_id) and not public.is_blocked_between(author_id, (select auth.uid())));

-- can_view_post est faux si l'auteur du post t'a bloqué (ou l'inverse).
create policy "comments: commentaire par soi sur un post visible"
  on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select public.is_active_user())
    and public.can_view_post(post_id)
  );

create policy "comments: suppression par l'auteur du commentaire ou du post"
  on public.comments for delete to authenticated
  using (
    author_id = (select auth.uid())
    or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid()))
  );

-- -----------------------------------------------------------------------------
-- job_offers
-- -----------------------------------------------------------------------------
grant select, delete on public.job_offers to authenticated;
grant insert (id, author_id, contract, title, company, city, salary, url, description, contact, expires_at)
  on public.job_offers to authenticated;
grant update (contract, title, company, city, salary, url, description, contact, expires_at)
  on public.job_offers to authenticated;

create policy "job_offers: lecture par les membres non bloqués"
  on public.job_offers for select to authenticated
  using (author_id = (select auth.uid()) or not public.is_blocked_between(author_id, (select auth.uid())));

create policy "job_offers: publication par soi"
  on public.job_offers for insert to authenticated
  with check (author_id = (select auth.uid()) and (select public.is_active_user()));

create policy "job_offers: modification par l'auteur"
  on public.job_offers for update to authenticated
  using (author_id = (select auth.uid()) and (select public.is_active_user()))
  with check (author_id = (select auth.uid()));

create policy "job_offers: suppression par l'auteur"
  on public.job_offers for delete to authenticated
  using (author_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- offer_interests
-- -----------------------------------------------------------------------------
grant select, delete on public.offer_interests to authenticated;
grant insert (offer_id, user_id) on public.offer_interests to authenticated;

create policy "offer_interests: lecture par soi et par l'auteur de l'offre"
  on public.offer_interests for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      exists (select 1 from public.job_offers o where o.id = offer_id and o.author_id = (select auth.uid()))
      and not public.is_blocked_between(user_id, (select auth.uid()))
    )
  );

create policy "offer_interests: intérêt par soi pour l'offre d'un autre"
  on public.offer_interests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select public.is_active_user())
    -- La RLS de job_offers masque les offres des personnes bloquées.
    and exists (select 1 from public.job_offers o where o.id = offer_id and o.author_id <> (select auth.uid()))
  );

create policy "offer_interests: retrait par soi"
  on public.offer_interests for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Messagerie (création des conversations/membres : RPC uniquement)
-- -----------------------------------------------------------------------------
grant select on public.conversations to authenticated;

create policy "conversations: lecture par les membres"
  on public.conversations for select to authenticated
  using (public.is_conversation_member(id, (select auth.uid())));

grant select on public.conversation_members to authenticated;
grant update (last_read_at) on public.conversation_members to authenticated;

create policy "conversation_members: lecture par les membres"
  on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id, (select auth.uid())));

create policy "conversation_members: maj de sa ligne (last_read_at)"
  on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, delete on public.messages to authenticated;
grant insert (id, conversation_id, sender_id, body, media_path, media_kind) on public.messages to authenticated;

-- Blocage (« le bloqué ne voit plus rien ») : les messages entre deux personnes qui
-- se bloquent deviennent invisibles l'un pour l'autre, y compris dans un groupe.
create policy "messages: lecture par les membres de la conversation"
  on public.messages for select to authenticated
  using (
    public.is_conversation_member(conversation_id, (select auth.uid()))
    and (sender_id = (select auth.uid()) or not public.is_blocked_between(sender_id, (select auth.uid())))
  );

create policy "messages: envoi par un membre (1:1 : amis et sans blocage)"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select public.is_active_user())
    and public.can_send_message(conversation_id)
    and (media_path is null or split_part(media_path, '/', 1) = (select auth.uid())::text)
  );

create policy "messages: suppression par l'expéditeur"
  on public.messages for delete to authenticated
  using (sender_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- notifications (création : triggers uniquement)
-- -----------------------------------------------------------------------------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "notifications: lecture par le destinataire"
  on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and (actor_id is null or not public.is_blocked_between(actor_id, (select auth.uid())))
  );

create policy "notifications: marquer comme lue"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "notifications: suppression par le destinataire"
  on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Modération
--
-- Identité des modérateurs (reports.resolved_by, moderation_actions.moderator_id) :
-- jamais lisible par les membres, modérateurs compris (privilèges colonne par
-- colonne) => pas de select('*') sur ces deux tables : lister les colonnes. Lecture
-- complète réservée au service_role (côté serveur).
--
-- Retrait de contenu / suspension : AUCUNE politique UPDATE/DELETE « modérateur »
-- sur les contenus. Une décision s'applique en insérant une ligne dans
-- moderation_actions (RLS : is_moderator()) ; le trigger supprime le contenu,
-- suspend, clôt les signalements et notifie, dans la même transaction, avec un
-- exposé des motifs obligatoire. Aucun retrait possible sans trace.
-- -----------------------------------------------------------------------------

-- reports : insertion par soi (le trigger fige la copie du contenu) ; lecture de ses
-- propres signalements, ou de tous pour les modérateurs ; aucune modification.
grant select (
  id, reporter_id, target_type, target_id, target_user_id, reason, details,
  content_snapshot, status, resolved_at, resolution_note,
  authorities_notified_at, authorities_note, legal_hold, created_at
) on public.reports to authenticated;
grant insert (reporter_id, target_type, target_id, reason, details) on public.reports to authenticated;
-- Suivi légal (transmission aux autorités, gel) : colonnes modifiables par les modérateurs
-- seulement (privilèges par colonne + politique). Le signaleur les voit sur ses propres
-- signalements : n'écrire dans authorities_note qu'une référence courte.
grant update (authorities_notified_at, authorities_note, legal_hold) on public.reports to authenticated;

create policy "reports: lecture par le signaleur et les modérateurs"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_moderator()));

create policy "reports: signalement par soi"
  on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));

create policy "reports: suivi légal par les modérateurs"
  on public.reports for update to authenticated
  using ((select public.is_moderator()))
  with check ((select public.is_moderator()));

-- moderators : lecture de sa propre ligne (ou de toutes pour un modérateur) ; écriture
-- uniquement en SQL / service_role.
grant select on public.moderators to authenticated;

create policy "moderators: lecture par soi et les modérateurs"
  on public.moderators for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_moderator()));

-- moderation_actions : décisions lisibles par la personne concernée et les
-- modérateurs ; insertion par un modérateur en son nom ; ni modification ni suppression.
-- Un classement sans suite (report_dismissed) n'est PAS montré à la personne visée :
-- il ne restreint rien chez elle et révélerait l'existence (et, dans une conversation
-- à deux, l'auteur) du signalement. Seul le signaleur en est informé (reports.status).
-- legal_hold n'est PAS lisible par les membres (ne pas révéler une procédure à la
-- personne visée) : les modérateurs le lisent avec moderation_action_holds(ids).
grant select (
  id, target_type, target_id, target_user_id, report_id, action, reason_category,
  ground_type, ground_reference, automated, statement, suspended_until, content_snapshot, created_at
) on public.moderation_actions to authenticated;
grant insert (
  moderator_id, target_type, target_id, report_id, action, reason_category,
  ground_type, ground_reference, automated, statement, suspended_until, legal_hold
) on public.moderation_actions to authenticated;
grant update (legal_hold) on public.moderation_actions to authenticated;

create policy "moderation_actions: lecture par la cible et les modérateurs"
  on public.moderation_actions for select to authenticated
  using (
    (target_user_id = (select auth.uid()) and action <> 'report_dismissed')
    or (select public.is_moderator())
  );

create policy "moderation_actions: décision prise par un modérateur"
  on public.moderation_actions for insert to authenticated
  with check (moderator_id = (select auth.uid()) and (select public.is_moderator()));

create policy "moderation_actions: gel par les modérateurs"
  on public.moderation_actions for update to authenticated
  using ((select public.is_moderator()))
  with check ((select public.is_moderator()));

-- public_notices : aucune insertion par anon/authenticated (service_role uniquement) ;
-- lecture et changement de statut par les modérateurs.
grant select on public.public_notices to authenticated;
-- Traitement : statut + décision (obligatoire pour clore), accusés, autorités, gel.
-- resolved_at et les horodatages d'envoi sont posés par le trigger.
grant update (
  status, decision_note, acknowledged_at, decision_notified_at,
  authorities_notified_at, authorities_note, legal_hold
) on public.public_notices to authenticated;

create policy "public_notices: lecture par les modérateurs"
  on public.public_notices for select to authenticated
  using ((select public.is_moderator()));

create policy "public_notices: traitement par les modérateurs"
  on public.public_notices for update to authenticated
  using ((select public.is_moderator()))
  with check ((select public.is_moderator()));
