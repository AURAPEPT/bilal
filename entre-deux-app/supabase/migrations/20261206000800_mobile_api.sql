-- =============================================================================
-- Entre-Deux — 8 : API mobile (appli iPhone)
--
-- 1. Registre des médias vérifiés (ferme le constat B2 de docs/SECURITE.md) :
--    un membre ne peut rattacher à un post, un message, son profil ou un groupe qu'un
--    fichier dont le serveur a vérifié le contenu réel (src/lib/media/verify.ts, appelé
--    par les Server Actions du site ET par POST /api/v1/media/verify).
-- 2. Filtre de contenu (règle 1.2 de l'App Store Review Guidelines : « A method for
--    filtering objectionable material from being posted to the app ») : liste de termes
--    gérée par la modération, appliquée aux textes publiés par les membres.
--
-- Le service_role (auth.uid() nul : serveur, tâches planifiées, migrations) n'est
-- concerné ni par le registre ni par le filtre.
-- =============================================================================

-- =============================================================================
-- 1. Registre des médias vérifiés
-- =============================================================================

-- Une ligne par fichier vérifié. L'empreinte (object_id, object_version) est celle de la
-- ligne storage.objects lue AVANT la lecture des octets : si le fichier a été remplacé
-- pendant la vérification, l'inscription est refusée.
create table private.verified_media (
  bucket_id text not null,
  name text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind public.media_kind not null,
  mime text not null,
  object_id uuid not null,
  object_version text,
  verified_at timestamptz not null default now(),
  constraint verified_media_pkey primary key (bucket_id, name),
  constraint verified_media_bucket check (bucket_id in ('avatars', 'post-media', 'message-media')),
  constraint verified_media_name_format check (
    name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$'
  ),
  constraint verified_media_owner_folder check (split_part(name, '/', 1) = owner_id::text),
  -- Mêmes types que les allowed_mime_types des buckets (migration 5) et que verify.ts.
  constraint verified_media_mime check (
    case bucket_id
      when 'avatars' then kind = 'image' and mime in ('image/jpeg', 'image/png', 'image/webp')
      when 'message-media' then kind = 'image' and mime in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
      when 'post-media' then
        (kind = 'image' and mime in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'))
        or (kind = 'video' and mime in ('video/mp4', 'video/webm', 'video/quicktime'))
      else false
    end
  )
);
create index verified_media_owner_idx on private.verified_media (owner_id);
create index verified_media_verified_at_idx on private.verified_media (verified_at);
revoke all on private.verified_media from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1.a Début de vérification (serveur uniquement) : limite de débit puis empreintes.
--   - 120 fichiers vérifiés par heure et par membre (journal private.rate_limit_events,
--     action « media_verify », purgé avec le profil) : au-delà, 'rate_limited'.
--   - Renvoie l'empreinte actuelle de chaque fichier présent (absent : pas de ligne).
-- -----------------------------------------------------------------------------
create or replace function public.begin_media_verification(p_owner uuid, p_bucket text, p_names text[])
returns table (object_name text, object_id uuid, object_version text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_name text;
  v_n integer := coalesce(cardinality(p_names), 0);
begin
  if p_owner is null
     or p_bucket is null or p_bucket not in ('avatars', 'post-media', 'message-media')
     or v_n not between 1 and 4
  then
    raise exception 'invalid_media' using hint = 'Arguments de vérification invalides.';
  end if;
  foreach v_name in array p_names loop
    if v_name is null
       or v_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|webm|mov)$'
       or split_part(v_name, '/', 1) <> p_owner::text
    then
      raise exception 'invalid_media' using hint = 'Chemin hors du dossier du membre.';
    end if;
  end loop;

  -- Sérialise les vérifications concurrentes d'un même membre.
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text || ':media_verify', 0));
  delete from private.rate_limit_events e
  where e.user_id = p_owner and e.action = 'media_verify' and e.created_at < now() - interval '25 hours';
  select count(*) into v_count
  from private.rate_limit_events e
  where e.user_id = p_owner and e.action = 'media_verify' and e.created_at > now() - interval '1 hour';
  if v_count + v_n > 120 then
    raise exception 'rate_limited' using hint = 'Limite : 120 fichiers vérifiés par heure.';
  end if;
  insert into private.rate_limit_events (user_id, action)
  select p_owner, 'media_verify' from generate_series(1, v_n);

  return query
    select o.name, o.id, o.version
    from storage.objects o
    where o.bucket_id = p_bucket and o.name = any (p_names);
end;
$$;

-- -----------------------------------------------------------------------------
-- 1.b Inscription (serveur uniquement), après lecture des octets.
--   p_items : [{ "name", "kind", "mime", "object_id", "object_version" }, …] (1 à 4).
--   Refuse ('invalid_media') si un fichier a disparu ou changé depuis begin_media_verification.
-- -----------------------------------------------------------------------------
create or replace function public.register_verified_media(p_owner uuid, p_bucket text, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_n integer := 0;
begin
  if p_owner is null or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 4
  then
    raise exception 'invalid_media' using hint = 'Arguments d''inscription invalides.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = p_bucket
        and o.name = v_item ->> 'name'
        and o.id = (v_item ->> 'object_id')::uuid
        and o.version is not distinct from (v_item ->> 'object_version')
    ) then
      raise exception 'invalid_media' using hint = 'Fichier remplacé ou supprimé pendant la vérification.';
    end if;

    begin
      insert into private.verified_media (bucket_id, name, owner_id, kind, mime, object_id, object_version)
      values (
        p_bucket,
        v_item ->> 'name',
        p_owner,
        (v_item ->> 'kind')::public.media_kind,
        v_item ->> 'mime',
        (v_item ->> 'object_id')::uuid,
        v_item ->> 'object_version'
      )
      on conflict (bucket_id, name) do update
        set owner_id = excluded.owner_id,
            kind = excluded.kind,
            mime = excluded.mime,
            object_id = excluded.object_id,
            object_version = excluded.object_version,
            verified_at = now();
    exception
      when check_violation or invalid_text_representation or foreign_key_violation or not_null_violation then
        raise exception 'invalid_media' using hint = 'Fichier, type ou propriétaire invalide.';
    end;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1.c Contrôle au rattachement : pour un membre, le fichier doit être inscrit, dans le
--     bon bucket, à son nom, du bon type, et toujours identique (même empreinte).
-- -----------------------------------------------------------------------------
create or replace function private.require_verified_media(p_bucket text, p_name text, p_kind public.media_kind)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or p_name is null then
    return;
  end if;
  if not exists (
    select 1
    from private.verified_media v
    join storage.objects o
      on o.bucket_id = v.bucket_id
     and o.name = v.name
     and o.id = v.object_id
     and o.version is not distinct from v.object_version
    where v.bucket_id = p_bucket
      and v.name = p_name
      and v.owner_id = v_uid
      and (p_kind is null or v.kind = p_kind)
  ) then
    raise exception 'invalid_media'
      using hint = 'Fichier non vérifié par le serveur, d''un autre bucket ou d''un autre membre.';
  end if;
end;
$$;

-- Triggers AFTER : la RLS et les contraintes (format du chemin, dossier…) passent d'abord,
-- leurs erreurs restent donc les mêmes qu'avant.
create or replace function private.post_media_verified_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.path, new.kind) is not distinct from (old.path, old.kind) then
    return null;
  end if;
  perform private.require_verified_media('post-media', new.path, new.kind);
  return null;
end;
$$;

create trigger post_media_verified_guard
  after insert or update of path, kind on public.post_media
  for each row execute function private.post_media_verified_guard();

create or replace function private.messages_verified_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.media_path is null
     or (tg_op = 'UPDATE' and new.media_path is not distinct from old.media_path)
  then
    return null;
  end if;
  perform private.require_verified_media('message-media', new.media_path, 'image');
  return null;
end;
$$;

create trigger messages_verified_guard
  after insert or update of media_path on public.messages
  for each row execute function private.messages_verified_guard();

create or replace function private.profiles_verified_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.avatar_path is null
     or (tg_op = 'UPDATE' and new.avatar_path is not distinct from old.avatar_path)
  then
    return null;
  end if;
  perform private.require_verified_media('avatars', new.avatar_path, 'image');
  return null;
end;
$$;

create trigger profiles_verified_guard
  after insert or update of avatar_path on public.profiles
  for each row execute function private.profiles_verified_guard();

-- Avatar d'un groupe (migration 7) : le contrôle « fichier existant dans le dossier de la
-- personne qui le pose » devient « fichier inscrit au registre à son nom ».
create or replace function private.communities_avatar_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.avatar_path is null or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.avatar_path is not distinct from old.avatar_path then
    return new;
  end if;
  perform private.require_verified_media('avatars', new.avatar_path, 'image');
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1.d Un fichier inscrit ne peut plus être remplacé, quel que soit le chemin d'envoi.
--     Sans politique UPDATE, un membre ne peut déjà pas écraser son fichier (upsert), mais :
--       - il peut le supprimer puis renvoyer un autre contenu sous le même nom ;
--       - un envoi par URL signée (createSignedUploadUrl) ne passe pas par les politiques
--         (« Storage skips policy checks for … uploads through a signed URL », documentation
--         Supabase, Storage > Access control), et peut écraser le fichier avec upsert.
--     Ce trigger refuse donc toute création sous un nom inscrit, et tout changement de
--     contenu (version), de nom ou de bucket d'un fichier inscrit, pour tous les rôles.
--     (Supabase permet les triggers sur storage.objects : changelog du 18/03/2025,
--     « Restricting Access on Auth, Storage, and Realtime Schemas on April 21, 2025 ».)
-- -----------------------------------------------------------------------------
create or replace function private.storage_objects_verified_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if exists (
      select 1 from private.verified_media v where v.bucket_id = new.bucket_id and v.name = new.name
    ) then
      raise exception 'invalid_media' using hint = 'Ce nom de fichier est déjà utilisé : envoie le fichier sous un nouveau nom.';
    end if;
  elsif (new.bucket_id, new.name, new.id, new.version) is distinct from (old.bucket_id, old.name, old.id, old.version)
        and exists (
          select 1 from private.verified_media v where v.bucket_id = old.bucket_id and v.name = old.name
        )
  then
    raise exception 'invalid_media' using hint = 'Un fichier vérifié ne peut pas être remplacé.';
  end if;
  return new;
end;
$$;

create trigger storage_objects_verified_lock
  before insert or update on storage.objects
  for each row execute function private.storage_objects_verified_lock();

-- -----------------------------------------------------------------------------
-- 1.e Purge quotidienne (route /api/cron/retention) : entrées rattachées à rien ET
--     (vérifiées il y a plus de 24 h OU dont le fichier n'existe plus). Une entrée encore
--     rattachée est gardée même si le fichier a disparu : son nom reste bloqué (1.d).
--     Les entrées d'un compte supprimé partent avec lui (clé étrangère en cascade).
-- -----------------------------------------------------------------------------
create or replace function public.purge_verified_media()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from private.verified_media v
  where (
      v.verified_at < now() - interval '24 hours'
      or not exists (select 1 from storage.objects o where o.bucket_id = v.bucket_id and o.name = v.name)
    )
    and not (v.bucket_id = 'post-media' and exists (select 1 from public.post_media m where m.path = v.name))
    and not (v.bucket_id = 'message-media' and exists (select 1 from public.messages m where m.media_path = v.name))
    and not (v.bucket_id = 'avatars' and exists (select 1 from public.profiles p where p.avatar_path = v.name))
    and not (v.bucket_id = 'avatars' and exists (select 1 from public.communities c where c.avatar_path = v.name));
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.begin_media_verification(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.register_verified_media(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.purge_verified_media() from public, anon, authenticated;
grant execute on function public.begin_media_verification(uuid, text, text[]) to service_role;
grant execute on function public.register_verified_media(uuid, text, jsonb) to service_role;
grant execute on function public.purge_verified_media() to service_role;

revoke all on function private.require_verified_media(text, text, public.media_kind) from public, anon, authenticated;
revoke all on function private.post_media_verified_guard() from public, anon, authenticated;
revoke all on function private.messages_verified_guard() from public, anon, authenticated;
revoke all on function private.profiles_verified_guard() from public, anon, authenticated;
revoke all on function private.communities_avatar_guard() from public, anon, authenticated;
revoke all on function private.storage_objects_verified_lock() from public, anon, authenticated;

-- =============================================================================
-- 2. Filtre de contenu
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 2.a Normalisation d'un texte pour la comparaison :
--   - décomposition Unicode (NFKD) puis retrait des accents ; æ, œ, ß, ø, đ, ł remplacés ;
--   - minuscules ;
--   - chiffres-leurres courants : 0→o, 1→i, 3→e, 4→a, 5→s, @→a, $→s ;
--   - tout autre caractère que [a-z0-9] devient un séparateur (espace unique) ;
--   - répétitions limitées à 3 (« connnnnard » → « connnard ») ;
--   - suites d'au moins 3 lettres isolées recollées (« n.e.g.r.e » → « negre »).
-- -----------------------------------------------------------------------------
create or replace function private.normalize_filter_text(p_text text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text;
  v_token text;
  v_run text := '';
  v_out text[] := '{}';
begin
  if p_text is null then
    return '';
  end if;
  v := normalize(p_text, NFKD);
  v := regexp_replace(v, '[̀-ͯ]', '', 'g');
  v := replace(replace(replace(replace(replace(v, 'Æ', 'ae'), 'æ', 'ae'), 'Œ', 'oe'), 'œ', 'oe'), 'ß', 'ss');
  v := translate(v, 'ØøĐđŁł', 'ooddll');
  v := lower(v);
  v := translate(v, '01345@$', 'oieasas');
  v := btrim(regexp_replace(v, '[^a-z0-9]+', ' ', 'g'));
  if v = '' then
    return '';
  end if;

  foreach v_token in array string_to_array(v, ' ') loop
    if char_length(v_token) = 1 then
      v_run := v_run || v_token;
    else
      if char_length(v_run) >= 3 then
        v_out := v_out || v_run;
      elsif v_run <> '' then
        v_out := v_out || string_to_array(v_run, null);
      end if;
      v_run := '';
      v_out := v_out || v_token;
    end if;
  end loop;
  if char_length(v_run) >= 3 then
    v_out := v_out || v_run;
  elsif v_run <> '' then
    v_out := v_out || string_to_array(v_run, null);
  end if;

  return regexp_replace(array_to_string(v_out, ' '), '([a-z0-9])\1\1\1+', '\1\1\1', 'g');
end;
$$;

-- -----------------------------------------------------------------------------
-- 2.b Expression régulière d'un terme normalisé, comparée au texte normalisé :
--   - mot entier ou suite de mots (début/fin de texte ou espace autour) : « arabe » ne
--     trouve rien dans « parabole » (pas de faux positif type « Scunthorpe ») ;
--   - un terme terminé par « * » est un préfixe (« youpin* » : youpin, youpine, youpins…) ;
--   - une lettre simple du terme accepte 1 ou au moins 3 répétitions dans le texte, une
--     lettre doublée au moins 2 : « sale » trouve « saaale » mais pas « salle » ;
--   - l'espace entre deux mots du terme est facultatif (« salenegre »).
-- -----------------------------------------------------------------------------
create or replace function private.filter_term_pattern(p_normalized text, p_prefix boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_chars text[] := string_to_array(coalesce(p_normalized, ''), null);
  v_len integer := coalesce(array_length(v_chars, 1), 0);
  v_body text := '';
  i integer := 1;
  j integer;
  c text;
begin
  while i <= v_len loop
    c := v_chars[i];
    j := i;
    while j < v_len and v_chars[j + 1] = c loop
      j := j + 1;
    end loop;
    if c = ' ' then
      v_body := v_body || ' ?';
    elsif j = i then
      v_body := v_body || '(?:' || c || '|' || c || c || c || '+)';
    else
      v_body := v_body || c || '{' || (j - i + 1) || ',}';
    end if;
    i := j + 1;
  end loop;
  return '(?:^| )' || v_body || case when p_prefix then '' else '(?: |$)' end;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2.c Liste des termes refusés. Gérée par la modération avec la clé service_role
--     (SQL Editor du tableau de bord ou API), jamais lisible ni modifiable par les membres :
--       insert into public.moderation_terms (term, note) values ('sale xxx', 'injure raciste');
--       insert into public.moderation_terms (term, note) values ('xxx*', 'préfixe : xxx, xxxs…');
--       delete from public.moderation_terms where term = 'sale xxx';
--     `normalized`, `is_prefix` et `pattern` sont calculés par le trigger.
-- -----------------------------------------------------------------------------
create table public.moderation_terms (
  id uuid primary key default gen_random_uuid(),
  term text not null,
  normalized text not null,
  is_prefix boolean not null default false,
  pattern text not null,
  note text,
  created_at timestamptz not null default now(),
  constraint moderation_terms_term_length check (char_length(btrim(term)) between 2 and 100),
  constraint moderation_terms_normalized_length check (char_length(replace(normalized, ' ', '')) >= 2),
  constraint moderation_terms_note_length check (note is null or char_length(note) <= 300),
  constraint moderation_terms_normalized_key unique (normalized, is_prefix)
);

alter table public.moderation_terms enable row level security;
revoke all on public.moderation_terms from public, anon, authenticated;
grant all on public.moderation_terms to service_role;

create or replace function private.moderation_terms_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_term text := btrim(new.term);
begin
  new.is_prefix := right(v_term, 1) = '*';
  new.normalized := private.normalize_filter_text(rtrim(v_term, '*'));
  new.pattern := private.filter_term_pattern(new.normalized, new.is_prefix);
  if tg_op = 'INSERT' then
    new.created_at := now();
  end if;
  return new;
end;
$$;

create trigger moderation_terms_before_write
  before insert or update on public.moderation_terms
  for each row execute function private.moderation_terms_before_write();

create or replace function private.contains_filtered_term(p_text text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with n as (select private.normalize_filter_text(p_text) as v)
  select exists (
    select 1 from public.moderation_terms t, n
    where n.v <> '' and n.v ~ t.pattern
  )
$$;

-- -----------------------------------------------------------------------------
-- 2.d Trigger générique : content_filter_guard('<colonne>', …). Pour un membre seulement
--     (auth.uid() non nul), à l'insertion et quand le texte change. Ignoré dans un
--     trigger imbriqué (réinitialisation d'un profil par la modération, compteurs).
--     L'indice (hint) ne nomme que la table et la colonne, jamais le terme.
-- -----------------------------------------------------------------------------
create or replace function private.content_filter_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb;
  v_old jsonb;
  v_col text;
  i integer;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return null;
  end if;
  v_new := to_jsonb(new);
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
  end if;
  for i in 0 .. tg_nargs - 1 loop
    v_col := tg_argv[i];
    continue when v_new ->> v_col is null;
    continue when v_old is not null and (v_old ->> v_col) is not distinct from (v_new ->> v_col);
    if private.contains_filtered_term(v_new ->> v_col) then
      raise exception 'content_filtered' using hint = format('%s.%s', tg_table_name, v_col);
    end if;
  end loop;
  return null;
end;
$$;

create trigger posts_content_filter
  after insert or update of body on public.posts
  for each row execute function private.content_filter_guard('body');
create trigger comments_content_filter
  after insert or update of body on public.comments
  for each row execute function private.content_filter_guard('body');
create trigger messages_content_filter
  after insert or update of body on public.messages
  for each row execute function private.content_filter_guard('body');
create trigger job_offers_content_filter
  after insert or update of title, company, city, salary, url, description, contact on public.job_offers
  for each row execute function private.content_filter_guard('title', 'company', 'city', 'salary', 'url', 'description', 'contact');
create trigger profiles_content_filter
  after insert or update of username, display_name, bio, job_search, city on public.profiles
  for each row execute function private.content_filter_guard('username', 'display_name', 'bio', 'job_search', 'city');
create trigger communities_content_filter
  after insert or update of slug, name, description on public.communities
  for each row execute function private.content_filter_guard('slug', 'name', 'description');
create trigger conversations_content_filter
  after insert or update of title on public.conversations
  for each row execute function private.content_filter_guard('title');

revoke all on function private.normalize_filter_text(text) from public, anon, authenticated;
revoke all on function private.filter_term_pattern(text, boolean) from public, anon, authenticated;
revoke all on function private.moderation_terms_before_write() from public, anon, authenticated;
revoke all on function private.contains_filtered_term(text) from public, anon, authenticated;
revoke all on function private.content_filter_guard() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2.e Liste de départ, volontairement courte : injures racistes, antisémites ou
--     homophobes sans autre sens courant, appels au meurtre d'un groupe, menaces
--     explicites. Pas de mot seul ambigu (« noir », « arabe », « pd »…), pour éviter de
--     bloquer des messages légitimes. La modération de l'éditeur DOIT la compléter
--     (voir docs/handoff/BACKEND.md, « Filtre de contenu »).
-- -----------------------------------------------------------------------------
insert into public.moderation_terms (term, note) values
  ('bougnoul*', 'injure raciste'),
  ('youpin*', 'injure antisémite'),
  ('crouille*', 'injure raciste'),
  ('sale negre', 'injure raciste'),
  ('sales negres', 'injure raciste'),
  ('sale negresse', 'injure raciste'),
  ('sale arabe', 'injure raciste'),
  ('sales arabes', 'injure raciste'),
  ('sale juif', 'injure antisémite'),
  ('sale juive', 'injure antisémite'),
  ('sales juifs', 'injure antisémite'),
  ('sale pede', 'injure homophobe'),
  ('sales pedes', 'injure homophobe'),
  ('sale pd', 'injure homophobe'),
  ('mort aux juifs', 'appel au meurtre'),
  ('mort aux arabes', 'appel au meurtre'),
  ('mort aux noirs', 'appel au meurtre'),
  ('mort aux musulmans', 'appel au meurtre'),
  ('mort aux pedes', 'appel au meurtre'),
  ('heil hitler', 'apologie du nazisme'),
  ('sieg heil', 'apologie du nazisme'),
  ('je vais te tuer', 'menace de mort'),
  ('je vais te buter', 'menace de mort'),
  ('je vais t egorger', 'menace de mort'),
  ('je vais te violer', 'menace de viol'),
  ('on va te violer', 'menace de viol')
on conflict do nothing;
