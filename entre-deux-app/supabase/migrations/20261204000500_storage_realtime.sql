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
-- avatars (bucket public : les URL publiques ne passent pas par la RLS)
-- -----------------------------------------------------------------------------
create policy "avatars: lecture par les membres connectés"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars');

-- Possible pendant l'onboarding, mais pas pendant une suspension.
create policy "avatars: envoi dans son dossier"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.suspended_until > now()
    )
  );

create policy "avatars: suppression dans son dossier"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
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
  );

-- -----------------------------------------------------------------------------
-- Realtime : la RLS (select) est appliquée à chaque abonné.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['messages', 'notifications', 'conversation_members'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
