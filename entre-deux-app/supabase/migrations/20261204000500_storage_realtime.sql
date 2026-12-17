-- =============================================================================
-- Entre-Deux — 5/5 : Storage (buckets + politiques) et Realtime
--
-- Chemin obligatoire de tout fichier : {auth.uid()}/{uuid}.{ext}
-- (le client génère l'uuid ; l'extension suit le type MIME).
-- Pas de politique UPDATE : un fichier publié ne peut pas être remplacé
-- (upload avec upsert: false uniquement).
-- Les limites de taille et de type MIME sont appliquées par l'API Storage
-- (colonnes file_size_limit / allowed_mime_types des buckets).
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152,
    array['image/jpeg', 'image/png', 'image/webp']),
  ('post-media', 'post-media', false, 52428800,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']),
  ('message-media', 'message-media', false, 10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  -- Preuves des contenus retirés (règlement (UE) 2021/784 art. 6) : AUCUNE politique,
  -- accessible au seul service_role. Voir public.moderation_evidence (migration 6/6).
  ('moderation-evidence', 'moderation-evidence', false, 52428800, null)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- Preuves : un fichier cité dans la copie figée d'un signalement ou d'une décision de
-- modération ne peut pas être supprimé par son propriétaire (sinon l'auteur d'un contenu
-- signalé effacerait la preuve avant l'examen). Ne répond que pour les fichiers du dossier
-- de l'appelant (NULL sinon) : aucune information sur les fichiers des autres.
-- -----------------------------------------------------------------------------
-- Vrai si le compte courant est suspendu (security definer : la date de suspension n'est pas
-- lisible directement par les membres, migration 7/7). Sert à la politique d'envoi d'avatar,
-- possible pendant l'onboarding (is_active_user() exigerait un profil terminé).
create or replace function public.current_user_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.suspended_until > now()
  )
$$;
revoke all on function public.current_user_suspended() from public, anon;
grant execute on function public.current_user_suspended() to authenticated;

create or replace function public.is_own_media_evidence(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_path jsonb := jsonb_build_object('p', object_name);
begin
  if v_uid is null or split_part(object_name, '/', 1) <> v_uid::text then
    return null;
  end if;
  return exists (
    select 1 from public.reports r
    where r.content_snapshot is not null
      and jsonb_path_exists(r.content_snapshot, 'lax $.** ? (@ == $p)', v_path)
  ) or exists (
    select 1 from public.moderation_actions a
    where a.content_snapshot is not null
      and jsonb_path_exists(a.content_snapshot, 'lax $.** ? (@ == $p)', v_path)
  );
end;
$$;

revoke all on function public.is_own_media_evidence(text) from public, anon;
grant execute on function public.is_own_media_evidence(text) to authenticated;

-- -----------------------------------------------------------------------------
-- avatars (bucket public : les URL publiques ne passent pas par la RLS)
-- -----------------------------------------------------------------------------
-- Bucket public : l'affichage passe par l'URL publique, sans RLS. La politique SELECT ne sert
-- qu'à l'API (liste, suppression) : limitée à son dossier, sinon tout membre pourrait lister
-- les dossiers, donc les identifiants de tous les comptes.
create policy "avatars: lecture de son dossier"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Possible pendant l'onboarding, mais pas pendant une suspension.
create policy "avatars: envoi dans son dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and not public.current_user_suspended()
  );

create policy "avatars: suppression dans son dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and public.is_own_media_evidence(name) is not true
  );

-- -----------------------------------------------------------------------------
-- post-media (privé) : lecture si le fichier est rattaché à un post visible
-- -----------------------------------------------------------------------------
create policy "post-media: lecture de ses fichiers ou d'un post visible"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'post-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid()::text)
      or public.can_read_post_media(name)
    )
  );

create policy "post-media: envoi dans son dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$'
    and (select public.is_active_user())
  );

create policy "post-media: suppression dans son dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'post-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and public.is_own_media_evidence(name) is not true
  );

-- -----------------------------------------------------------------------------
-- message-media (privé) : lecture par les membres de la conversation du message
-- -----------------------------------------------------------------------------
create policy "message-media: lecture de ses fichiers ou par les membres"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'message-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid()::text)
      or public.can_read_message_media(name)
    )
  );

create policy "message-media: envoi dans son dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$'
    and (select public.is_active_user())
  );

create policy "message-media: suppression dans son dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'message-media'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and public.is_own_media_evidence(name) is not true
  );

-- -----------------------------------------------------------------------------
-- Realtime : la RLS (select) est appliquée à chaque abonné pour les INSERT et UPDATE, mais
-- PAS aux DELETE (l'ancienne ligne, réduite à sa clé primaire, part à tous les abonnés).
-- Ne publier que des tables dont la clé primaire ne révèle rien : messages et notifications
-- (un simple id). conversation_members (paires conversation/membre) n'est PAS publiée :
-- l'ajout à un groupe est signalé par la notification « conversation_added ».
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['messages', 'notifications'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
