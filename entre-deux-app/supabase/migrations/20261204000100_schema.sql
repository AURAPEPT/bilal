-- =============================================================================
-- Entre-Deux — 1/5 : schéma (types, tables, contraintes, index)
-- Source de vérité : docs/ARCHITECTURE.md §3.
-- Conventions :
--   * toutes les tables ont `created_at timestamptz not null default now()` ;
--   * les colonnes « soi-même » ont `default auth.uid()` (le client peut les omettre,
--     les politiques RLS vérifient l'égalité avec auth.uid()) ;
--   * les compteurs (like_count, comment_count, interest_count, member_count) sont
--     maintenus par des triggers et ne sont pas modifiables par les clients.
-- =============================================================================

-- Schéma interne, NON exposé par l'API (PostgREST n'expose que `public`) :
-- fonctions de triggers, journal des limites de débit, etc.
create schema if not exists private;
revoke all on schema private from public;

-- -----------------------------------------------------------------------------
-- Types énumérés
-- -----------------------------------------------------------------------------
create type public.profile_status as enum ('en_recherche', 'en_formation', 'en_poste', 'autre');
create type public.friendship_status as enum ('pending', 'accepted');
create type public.post_category as enum ('tip', 'discut', 'sortie', 'moral');
create type public.post_visibility as enum ('public', 'friends');
create type public.media_kind as enum ('image', 'video');
create type public.contract_type as enum ('interim', 'cdd', 'cdi', 'alternance', 'saisonnier');
create type public.community_visibility as enum ('public', 'private');
create type public.community_role as enum ('owner', 'admin', 'member');
create type public.membership_status as enum ('active', 'pending');
create type public.conversation_role as enum ('admin', 'member');
create type public.notification_type as enum (
  'friend_request',      -- entity_id = friendships.id
  'friend_accepted',     -- entity_id = friendships.id
  'post_like',           -- entity_id = posts.id
  'post_comment',        -- entity_id = posts.id
  'offer_interest',      -- entity_id = job_offers.id
  'community_request',   -- entity_id = communities.id (demande d'adhésion, envoyée aux owner/admin)
  'community_approved',  -- entity_id = communities.id (demande acceptée)
  'conversation_added',  -- entity_id = conversations.id (ajout à un groupe de discussion)
  'moderation',          -- entity_id = moderation_actions.id (décision me concernant, art. 17 DSA)
  'report_resolved'      -- entity_id = reports.id (décision sur mon signalement, art. 16 DSA)
);
create type public.report_target as enum ('post', 'comment', 'message', 'profile', 'offer', 'community');
-- Motifs des signalements in-app (et catégories des décisions de modération).
create type public.report_reason as enum (
  'spam', 'arnaque', 'harcelement', 'haine', 'contenu_choquant',
  'moins_de_15_ans',     -- personne de moins de 15 ans (docs/CONFORMITE.md D1)
  'terrorisme', 'abus_sexuel_mineur', 'vie_privee', 'usurpation',
  'autre'
);
create type public.report_status as enum ('open', 'actioned', 'dismissed');
create type public.moderation_action_type as enum (
  'content_removed',     -- contenu retiré (supprimé ; profil : champs publics réinitialisés)
  'account_suspended',   -- compte suspendu jusqu'à suspended_until
  'warning',             -- avertissement, sans autre effet
  'report_dismissed',    -- signalement(s) classé(s) sans suite
  'suspension_lifted'    -- levée anticipée d'une suspension (recours, art. 20 DSA)
);
-- Fondement d'une décision (art. 17 §3 d-e DSA) : contenu illicite ou règles d'Entre-Deux.
create type public.moderation_ground_type as enum ('illegal', 'terms');
-- Motifs du formulaire /signaler (art. 16 DSA), cf. docs/CONFORMITE.md D3.
create type public.notice_reason as enum (
  'terrorisme', 'abus_sexuel_mineur', 'haine', 'harcelement', 'arnaque', 'vie_privee',
  'usurpation', 'produits_illicites', 'droit_auteur', 'moins_de_15_ans', 'autre'
);

-- -----------------------------------------------------------------------------
-- profiles : une ligne par compte (créée par trigger à l'inscription)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text not null,
  avatar_path text,
  bio text,
  job_search text,
  city text,
  status public.profile_status not null default 'en_recherche',
  onboarded_at timestamptz,
  terms_accepted_at timestamptz,
  -- Attestation d'âge (case « j'ai l'âge minimum ») : horodatée par le serveur, définitive.
  age_attested_at timestamptz,
  -- Suspension (modération) : jusqu'à cette date, plus aucune publication. Non modifiable par soi.
  suspended_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_key unique (username),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_display_name_length check (
    char_length(btrim(display_name)) between 1 and 50
    and char_length(display_name) <= 50
    and display_name !~ '[[:cntrl:]]'
  ),
  constraint profiles_avatar_path_format check (
    avatar_path is null
    or (
      split_part(avatar_path, '/', 1) = id::text
      and avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    )
  ),
  constraint profiles_bio_length check (bio is null or char_length(bio) <= 160),
  constraint profiles_job_search_length check (job_search is null or char_length(job_search) <= 60),
  constraint profiles_city_length check (city is null or char_length(city) <= 50),
  -- On ne peut pas finir l'onboarding sans avoir accepté CGU/confidentialité ni attesté son âge.
  constraint profiles_onboarding_requirements check (
    onboarded_at is null or (terms_accepted_at is not null and age_attested_at is not null)
  )
);

-- -----------------------------------------------------------------------------
-- friendships : une seule ligne par paire non ordonnée
-- -----------------------------------------------------------------------------
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status public.friendship_status not null default 'pending',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint friendships_not_self check (requester_id <> addressee_id)
);
create unique index friendships_pair_key
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_requester_idx on public.friendships (requester_id, status);
create index friendships_addressee_idx on public.friendships (addressee_id, status);

-- -----------------------------------------------------------------------------
-- blocks
-- -----------------------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blocks_pkey primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

-- -----------------------------------------------------------------------------
-- communities (+ membres)
-- -----------------------------------------------------------------------------
create table public.communities (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text not null default '',
  visibility public.community_visibility not null default 'public',
  -- Propriétaire actuel. Null seulement de façon transitoire (suppression de compte) :
  -- un trigger transfère la propriété au plus ancien admin/membre actif.
  owner_id uuid references public.profiles (id) on delete set null,
  avatar_path text,
  member_count integer not null default 0,
  created_at timestamptz not null default now(),
  constraint communities_slug_key unique (slug),
  constraint communities_slug_format check (slug ~ '^[a-z0-9-]{3,40}$'),
  constraint communities_name_length check (
    char_length(btrim(name)) between 1 and 50 and char_length(name) <= 50 and name !~ '[[:cntrl:]]'
  ),
  constraint communities_description_length check (char_length(description) <= 300),
  constraint communities_avatar_path_format check (
    avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
  ),
  constraint communities_member_count_positive check (member_count >= 0)
);
create index communities_owner_idx on public.communities (owner_id);

create table public.community_members (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.community_role not null default 'member',
  status public.membership_status not null default 'pending',
  created_at timestamptz not null default now(),
  constraint community_members_pkey primary key (community_id, user_id)
);
create index community_members_user_idx on public.community_members (user_id);
create index community_members_status_idx on public.community_members (community_id, status, role);

-- -----------------------------------------------------------------------------
-- posts (+ médias, likes, commentaires)
-- -----------------------------------------------------------------------------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- Peut être vide si le post ne contient que des médias (validé côté application).
  body text not null default '',
  category public.post_category not null,
  visibility public.post_visibility not null default 'public',
  community_id uuid references public.communities (id) on delete cascade,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  constraint posts_body_length check (char_length(body) <= 1000),
  -- Dans une communauté, la visibilité est celle de la communauté.
  constraint posts_community_visibility check (community_id is null or visibility = 'public'),
  constraint posts_counts_positive check (like_count >= 0 and comment_count >= 0)
);
create index posts_feed_idx on public.posts (created_at desc, id desc) where community_id is null;
create index posts_author_idx on public.posts (author_id, created_at desc);
create index posts_community_idx on public.posts (community_id, created_at desc) where community_id is not null;

create table public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  path text not null,
  kind public.media_kind not null,
  width integer,
  height integer,
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  constraint post_media_path_key unique (path),
  constraint post_media_position_key unique (post_id, position),
  constraint post_media_position_range check (position between 0 and 3),
  constraint post_media_path_format check (
    split_part(path, '/', 1) = owner_id::text
    and path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$'
  ),
  constraint post_media_kind_matches_path check ((kind = 'video') = (path ~ '\.(mp4|webm|mov)$')),
  constraint post_media_dimensions check (
    (width is null or width between 1 and 20000) and (height is null or height between 1 and 20000)
  )
);
create index post_media_owner_idx on public.post_media (owner_id);

create table public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint post_likes_pkey primary key (post_id, user_id)
);
create index post_likes_user_idx on public.post_likes (user_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint comments_body_length check (char_length(btrim(body)) between 1 and 500 and char_length(body) <= 500)
);
create index comments_post_idx on public.comments (post_id, created_at);
create index comments_author_idx on public.comments (author_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Bons plans taff
-- -----------------------------------------------------------------------------
create table public.job_offers (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  contract public.contract_type not null,
  title text not null,
  -- Employeur, lieu et description obligatoires (code du travail L5331-3, L5332-2 : D2).
  company text not null,
  city text not null,
  salary text,
  url text,
  description text not null,
  contact text,
  interest_count integer not null default 0,
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  constraint job_offers_title_length check (
    char_length(btrim(title)) between 1 and 80 and char_length(title) <= 80 and title !~ '[[:cntrl:]]'
  ),
  constraint job_offers_company_length check (
    char_length(btrim(company)) between 1 and 60 and char_length(company) <= 60 and company !~ '[[:cntrl:]]'
  ),
  constraint job_offers_city_length check (
    char_length(btrim(city)) between 1 and 50 and char_length(city) <= 50 and city !~ '[[:cntrl:]]'
  ),
  constraint job_offers_salary_length check (salary is null or char_length(salary) <= 40),
  constraint job_offers_url_https check (
    url is null or (char_length(url) <= 500 and url ~ '^https://[^\s/?#@]+\.[^\s/?#@]+([/?#][^\s]*)?$')
  ),
  -- Retours à la ligne et tabulations permis ; aucun autre caractère de contrôle.
  constraint job_offers_description_length check (
    char_length(btrim(description, E' \t\r\n')) between 1 and 800 and char_length(description) <= 800
    and description !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
  ),
  constraint job_offers_contact_length check (contact is null or char_length(contact) <= 120),
  constraint job_offers_expiry_window check (expires_at > created_at and expires_at <= created_at + interval '90 days'),
  constraint job_offers_interest_count_positive check (interest_count >= 0)
);
create index job_offers_created_idx on public.job_offers (created_at desc);
create index job_offers_author_idx on public.job_offers (author_id, created_at desc);
create index job_offers_contract_idx on public.job_offers (contract, created_at desc);

create table public.offer_interests (
  offer_id uuid not null references public.job_offers (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint offer_interests_pkey primary key (offer_id, user_id)
);
create index offer_interests_user_idx on public.offer_interests (user_id);

-- -----------------------------------------------------------------------------
-- Messagerie
-- -----------------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text,
  created_by uuid references public.profiles (id) on delete set null,
  -- Conversations 1:1 uniquement : '<plus petit uuid>:<plus grand uuid>' (garantit l'unicité du DM).
  dm_key text,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  constraint conversations_dm_key_key unique (dm_key),
  constraint conversations_title_length check (
    title is null or (char_length(btrim(title)) between 1 and 50 and char_length(title) <= 50 and title !~ '[[:cntrl:]]')
  ),
  constraint conversations_kind check (
    (is_group and dm_key is null)
    or (not is_group and title is null and dm_key ~ '^[0-9a-f-]{36}:[0-9a-f-]{36}$')
  )
);
create index conversations_created_by_idx on public.conversations (created_by);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.conversation_role not null default 'member',
  last_read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint conversation_members_pkey primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null default '',
  media_path text,
  media_kind public.media_kind,
  created_at timestamptz not null default now(),
  constraint messages_body_length check (char_length(body) <= 2000),
  constraint messages_not_empty check (char_length(btrim(body)) > 0 or media_path is not null),
  constraint messages_media_consistency check ((media_path is null) = (media_kind is null)),
  -- Bucket message-media : images uniquement, dans le dossier de l'expéditeur.
  constraint messages_media_format check (
    media_path is null
    or (
      media_kind = 'image'
      and split_part(media_path, '/', 1) = sender_id::text
      and media_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$'
    )
  )
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);
create index messages_media_path_idx on public.messages (media_path) where media_path is not null;

-- -----------------------------------------------------------------------------
-- Notifications (créées uniquement par des triggers)
-- -----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_actor_idx on public.notifications (actor_id);
create index notifications_entity_idx on public.notifications (entity_id);

-- -----------------------------------------------------------------------------
-- Modération (DSA) : modérateurs, signalements, décisions, notices publiques
-- -----------------------------------------------------------------------------

-- Liste des modérateurs : gérée uniquement en SQL / service_role.
create table public.moderators (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Signalements des membres. content_snapshot est une copie du contenu visé faite par
-- trigger au moment du signalement (le modérateur n'a pas besoin d'accéder au contenu
-- d'origine, ni aux conversations privées) ; le client ne peut pas le fournir.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  -- set null : le signalement reste exploitable par la modération si le compte est supprimé.
  reporter_id uuid default auth.uid() references public.profiles (id) on delete set null,
  target_type public.report_target not null,
  target_id uuid not null,
  -- Auteur du contenu visé (rempli par trigger).
  target_user_id uuid references public.profiles (id) on delete set null,
  reason public.report_reason not null,
  details text,
  -- Toujours remplacée par le trigger (le défaut ne sert qu'à rendre la colonne
  -- facultative dans le type Insert généré : le client ne peut pas l'envoyer).
  content_snapshot jsonb not null default '{}'::jsonb,
  status public.report_status not null default 'open',
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  resolution_note text,
  -- Transmission aux autorités (art. 18 DSA, LCEN art. 6 : PHAROS, 17) et gel en cas de
  -- procédure (conservation au-delà des durées normales) : renseignés par les modérateurs.
  authorities_notified_at timestamptz,
  authorities_note text,
  legal_hold boolean not null default false,
  created_at timestamptz not null default now(),
  constraint reports_details_length check (details is null or char_length(details) <= 500),
  constraint reports_authorities_note_length check (
    authorities_note is null or (char_length(authorities_note) <= 300 and authorities_note !~ '[[:cntrl:]]')
  ),
  constraint reports_resolution_note_length check (resolution_note is null or char_length(resolution_note) <= 2000),
  constraint reports_once_per_target unique (reporter_id, target_type, target_id)
);
create index reports_target_idx on public.reports (target_type, target_id);
create index reports_status_idx on public.reports (status, created_at desc);
create index reports_target_user_idx on public.reports (target_user_id);
create index reports_resolved_by_idx on public.reports (resolved_by);

-- Décisions de modération (journal en ajout seul). Insérer une ligne APPLIQUE la
-- décision (trigger) : retrait du contenu, suspension, classement des signalements,
-- notification de la personne concernée (exposé des motifs, art. 17 DSA).
create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid default auth.uid() references public.profiles (id) on delete set null,
  target_type public.report_target not null,
  target_id uuid not null,
  -- Personne concernée (déduite du contenu visé par trigger).
  target_user_id uuid references public.profiles (id) on delete set null,
  report_id uuid references public.reports (id) on delete set null,
  action public.moderation_action_type not null,
  reason_category public.report_reason not null,
  -- Exposé des motifs communiqué à la personne concernée.
  statement text not null,
  -- Fin de suspension (action account_suspended uniquement).
  suspended_until timestamptz,
  -- Copie du contenu visé au moment de la décision (rempli par trigger).
  content_snapshot jsonb,
  -- Fondement (art. 17 §3 d-e DSA) : 'illegal' + texte de loi, ou 'terms' + article des
  -- CGU / des règles de la communauté (ex. « Code pénal, art. 225-2 », « CGU, Règles de publication »).
  ground_type public.moderation_ground_type not null,
  ground_reference text not null,
  -- Outil automatisé utilisé pour détecter ou décider (art. 17 §3 c DSA).
  automated boolean not null default false,
  -- Gel : conservation au-delà des durées normales (procédure en cours). Modérateurs seulement.
  legal_hold boolean not null default false,
  created_at timestamptz not null default now(),
  constraint moderation_actions_ground_reference check (
    char_length(btrim(ground_reference)) between 1 and 300 and char_length(ground_reference) <= 300
    and ground_reference !~ '[[:cntrl:]]'
  ),
  constraint moderation_actions_statement_length check (char_length(btrim(statement)) between 1 and 2000 and char_length(statement) <= 2000),
  constraint moderation_actions_suspension check ((action = 'account_suspended') = (suspended_until is not null))
);
create index moderation_actions_target_user_idx on public.moderation_actions (target_user_id, created_at desc);
create index moderation_actions_target_idx on public.moderation_actions (target_type, target_id);
create index moderation_actions_moderator_idx on public.moderation_actions (moderator_id);
create index moderation_actions_report_idx on public.moderation_actions (report_id);

-- Notifications de contenus illicites par des non-membres (art. 16 DSA, formulaire
-- /signaler). Insertion uniquement côté serveur (service_role), limite globale de débit.
create table public.public_notices (
  id uuid primary key default gen_random_uuid(),
  -- Nom et e-mail obligatoires, sauf motif « abus sexuel sur mineur » (art. 16 §2 c DSA).
  reporter_name text,
  reporter_email text,
  target_url text not null,
  reason public.notice_reason not null,
  details text not null,
  -- Déclaration de bonne foi obligatoire (art. 16 §2 d).
  good_faith boolean not null,
  status public.report_status not null default 'open',
  resolved_at timestamptz,
  -- Décision communiquée à l'auteur de la notice (art. 16 §5) : obligatoire pour clore.
  decision_note text,
  -- Accusé de réception et notification de la décision (posés par le serveur à l'envoi).
  acknowledged_at timestamptz,
  decision_notified_at timestamptz,
  -- Transmission aux autorités et gel (modérateurs), comme pour reports.
  authorities_notified_at timestamptz,
  authorities_note text,
  legal_hold boolean not null default false,
  created_at timestamptz not null default now(),
  constraint public_notices_contact_required check (
    reason = 'abus_sexuel_mineur' or (reporter_name is not null and reporter_email is not null)
  ),
  constraint public_notices_decision_note_length check (
    decision_note is null or (
      char_length(btrim(decision_note, E' \t\r\n')) between 1 and 2000 and char_length(decision_note) <= 2000
      and decision_note !~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
    )
  ),
  constraint public_notices_decision_required check (status = 'open' or decision_note is not null),
  constraint public_notices_authorities_note_length check (
    authorities_note is null or (char_length(authorities_note) <= 300 and authorities_note !~ '[[:cntrl:]]')
  ),
  constraint public_notices_reporter_name_length check (
    reporter_name is null
    or (char_length(btrim(reporter_name)) between 1 and 100 and char_length(reporter_name) <= 100 and reporter_name !~ '[[:cntrl:]]')
  ),
  constraint public_notices_reporter_email_format check (
    reporter_email is null or (char_length(reporter_email) <= 254 and reporter_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  ),
  constraint public_notices_target_url_length check (char_length(btrim(target_url)) between 1 and 2000 and char_length(target_url) <= 2000),
  constraint public_notices_details_length check (char_length(btrim(details)) between 1 and 2000 and char_length(details) <= 2000),
  constraint public_notices_good_faith check (good_faith)
);
create index public_notices_created_idx on public.public_notices (created_at desc);
create index public_notices_status_idx on public.public_notices (status, created_at desc);

-- -----------------------------------------------------------------------------
-- Journal interne des limites de débit (compte aussi les éléments supprimés depuis)
-- -----------------------------------------------------------------------------
create table private.rate_limit_events (
  user_id uuid not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_lookup_idx on private.rate_limit_events (user_id, action, created_at desc);
