-- =============================================================================
-- Scénario 90 : colonnes interdites, profils, onboarding, notifications
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('newbie', false);

-- -----------------------------------------------------------------------------
-- Privilèges colonne par colonne (vérifiés dans le catalogue)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  v_col text;
begin
  -- Colonnes que le client ne doit JAMAIS pouvoir modifier.
  for r in
    select * from (values
      ('profiles', array['id', 'created_at', 'updated_at', 'suspended_until']),
      ('friendships', array['id', 'requester_id', 'addressee_id', 'status', 'responded_at', 'created_at']),
      ('blocks', array['blocker_id', 'blocked_id', 'created_at']),
      ('communities', array['id', 'slug', 'owner_id', 'member_count', 'created_at']),
      ('community_members', array['community_id', 'user_id', 'created_at']),
      ('posts', array['id', 'author_id', 'community_id', 'like_count', 'comment_count', 'edited_at', 'created_at']),
      ('post_media', array['id', 'post_id', 'owner_id', 'path', 'kind', 'width', 'height', 'position', 'created_at']),
      ('post_likes', array['post_id', 'user_id', 'created_at']),
      ('comments', array['id', 'post_id', 'author_id', 'body', 'created_at']),
      ('job_offers', array['id', 'author_id', 'interest_count', 'created_at']),
      ('offer_interests', array['offer_id', 'user_id', 'created_at']),
      ('conversations', array['id', 'is_group', 'title', 'created_by', 'dm_key', 'last_message_at', 'created_at']),
      ('conversation_members', array['conversation_id', 'user_id', 'role', 'created_at']),
      ('messages', array['id', 'conversation_id', 'sender_id', 'body', 'media_path', 'media_kind', 'created_at']),
      ('notifications', array['id', 'user_id', 'actor_id', 'type', 'entity_id', 'created_at']),
      ('reports', array['id', 'reporter_id', 'target_type', 'target_id', 'target_user_id', 'reason', 'details',
                        'content_snapshot', 'status', 'resolved_by', 'resolved_at', 'resolution_note', 'created_at']),
      ('moderators', array['user_id', 'created_at']),
      ('moderation_actions', array['id', 'moderator_id', 'target_type', 'target_id', 'target_user_id', 'report_id',
                                   'action', 'reason_category', 'ground_type', 'ground_reference', 'automated',
                                   'statement', 'suspended_until', 'content_snapshot', 'created_at']),
      ('public_notices', array['id', 'reporter_name', 'reporter_email', 'target_url', 'reason', 'details',
                               'good_faith', 'resolved_at', 'created_at'])
    ) as t(tbl, cols)
  loop
    foreach v_col in array r.cols loop
      perform tests.ok(
        not has_column_privilege('authenticated', format('public.%I', r.tbl), v_col, 'UPDATE'),
        format('UPDATE interdit : %s.%s', r.tbl, v_col)
      );
    end loop;
  end loop;

  -- Colonnes que le client ne doit pas pouvoir fixer à la création.
  for r in
    select * from (values
      ('profiles', array['id', 'username', 'onboarded_at', 'terms_accepted_at', 'age_attested_at', 'suspended_until', 'created_at']),
      ('friendships', array['id', 'status', 'responded_at', 'created_at']),
      ('blocks', array['created_at']),
      ('communities', array['id', 'slug', 'name', 'owner_id', 'member_count', 'created_at']),
      ('community_members', array['community_id', 'user_id', 'role', 'status', 'created_at']),
      ('posts', array['like_count', 'comment_count', 'edited_at', 'created_at']),
      ('post_media', array['created_at']),
      ('post_likes', array['created_at']),
      ('comments', array['created_at']),
      ('job_offers', array['interest_count', 'created_at']),
      ('offer_interests', array['created_at']),
      ('conversations', array['id', 'is_group', 'dm_key', 'created_by', 'last_message_at', 'created_at']),
      ('conversation_members', array['conversation_id', 'user_id', 'role', 'last_read_at', 'created_at']),
      ('messages', array['created_at']),
      ('notifications', array['user_id', 'actor_id', 'type', 'entity_id', 'read_at', 'created_at']),
      ('reports', array['id', 'target_user_id', 'content_snapshot', 'status', 'resolved_by', 'resolved_at',
                        'resolution_note', 'authorities_notified_at', 'authorities_note', 'legal_hold', 'created_at']),
      ('moderators', array['user_id', 'created_at']),
      ('moderation_actions', array['id', 'target_user_id', 'content_snapshot', 'created_at']),
      ('public_notices', array['id', 'reporter_name', 'reporter_email', 'target_url', 'reason', 'details',
                               'good_faith', 'status', 'resolved_at', 'decision_note', 'acknowledged_at',
                               'decision_notified_at', 'authorities_notified_at', 'authorities_note', 'legal_hold',
                               'created_at'])
    ) as t(tbl, cols)
  loop
    foreach v_col in array r.cols loop
      perform tests.ok(
        not has_column_privilege('authenticated', format('public.%I', r.tbl), v_col, 'INSERT'),
        format('INSERT interdit : %s.%s', r.tbl, v_col)
      );
    end loop;
  end loop;

  -- Identité des modérateurs : jamais lisible avec une session de membre.
  perform tests.ok(
    not has_column_privilege('authenticated', 'public.reports', 'resolved_by', 'SELECT'),
    'SELECT interdit : reports.resolved_by (identité du modérateur)'
  );
  perform tests.ok(
    not has_column_privilege('authenticated', 'public.moderation_actions', 'moderator_id', 'SELECT'),
    'SELECT interdit : moderation_actions.moderator_id (identité du modérateur)'
  );
  perform tests.ok(
    not has_column_privilege('authenticated', 'public.moderation_actions', 'legal_hold', 'SELECT'),
    'SELECT interdit : moderation_actions.legal_hold (ne pas révéler une procédure à la personne visée)'
  );
  -- Aucune écriture des membres sur moderators / public_notices (hors statut).
  perform tests.ok(
    not has_table_privilege('authenticated', 'public.moderators', 'insert,update,delete'),
    'moderators : aucune écriture pour les membres'
  );
  perform tests.ok(
    not has_table_privilege('authenticated', 'public.public_notices', 'insert,delete'),
    'public_notices : ni insertion ni suppression par les membres'
  );
  perform tests.ok(
    not has_table_privilege('authenticated', 'public.moderation_actions', 'update,delete'),
    'moderation_actions : journal en ajout seul (ni UPDATE ni DELETE de la table ; seul legal_hold est modifiable)'
  );

  -- Aucun TRUNCATE / REFERENCES / TRIGGER pour les membres.
  for r in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    perform tests.ok(
      not has_table_privilege('authenticated', format('public.%I', r.tablename), 'truncate,references,trigger'),
      format('ni TRUNCATE, ni REFERENCES, ni TRIGGER sur public.%s', r.tablename)
    );
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profils
-- -----------------------------------------------------------------------------
select tests.login('alice');
select created_at as alice_created, terms_accepted_at as alice_terms, onboarded_at as alice_onboarded
from public.profiles where id = auth.uid() \gset
select tests.affects(
  $q$update public.profiles set display_name = 'Alice M.', bio = 'En recherche d''alternance', status = 'en_formation' where id = auth.uid()$q$,
  1, 'un membre modifie son profil'
);
select tests.affects(
  format('update public.profiles set display_name = %L where id = %L', 'Piraté', tests.uid('bob')),
  0, 'impossible de modifier le profil de quelqu''un d''autre'
);
select tests.throws(
  'update public.profiles set id = gen_random_uuid() where id = auth.uid()',
  '%permission denied%', 'profiles.id non modifiable'
);
select tests.throws(
  $q$update public.profiles set created_at = '2000-01-01' where id = auth.uid()$q$,
  '%permission denied%', 'profiles.created_at non modifiable'
);
select tests.throws(
  $q$update public.profiles set username = 'Alice!' where id = auth.uid()$q$,
  '%profiles_username_format%', 'pseudo au mauvais format refusé'
);
select tests.throws(
  $q$update public.profiles set username = 'bob' where id = auth.uid()$q$,
  '%profiles_username_key%', 'pseudo déjà pris refusé'
);
select tests.throws(
  format('update public.profiles set avatar_path = %L where id = auth.uid()', tests.uid('bob') || '/' || gen_random_uuid() || '.jpg'),
  '%profiles_avatar_path_format%', 'avatar hors de son dossier refusé'
);
select tests.throws(
  $q$update public.profiles set display_name = E'Alice\nAdmin' where id = auth.uid()$q$,
  '%profiles_display_name_length%', 'nom affiché avec caractères de contrôle refusé'
);
select tests.throws(
  $q$update public.profiles set display_name = '   ' where id = auth.uid()$q$,
  '%profiles_display_name_length%', 'nom affiché vide refusé'
);
select tests.throws(
  format('update public.profiles set bio = %L where id = auth.uid()', repeat('b', 161)),
  '%profiles_bio_length%', 'bio de plus de 160 caractères refusée'
);
update public.profiles
set terms_accepted_at = '2099-01-01', onboarded_at = null
where id = auth.uid();
select tests.ok(
  (select terms_accepted_at = :'alice_terms'::timestamptz and onboarded_at = :'alice_onboarded'::timestamptz
   from public.profiles where id = auth.uid()),
  'acceptation des CGU et onboarding définitifs (ni modifiables ni annulables)'
);
select tests.is(
  (select created_at from public.profiles where id = auth.uid()), :'alice_created'::timestamptz,
  'created_at inchangé'
);
select tests.logout();

-- Onboarding : CGU et attestation d'âge obligatoires, horodatages fixés par le serveur.
select tests.login('newbie');
select tests.throws(
  'update public.profiles set onboarded_at = now() where id = auth.uid()',
  '%profiles_onboarding_requirements%', 'onboarding impossible sans accepter les CGU ni attester son âge'
);
select tests.throws(
  'update public.profiles set onboarded_at = now(), terms_accepted_at = now() where id = auth.uid()',
  '%profiles_onboarding_requirements%', 'onboarding impossible sans attestation d''âge'
);
select tests.throws(
  'update public.profiles set suspended_until = null where id = auth.uid()',
  '%permission denied%', 'suspended_until non modifiable par soi'
);
select tests.affects(
  $q$update public.profiles
     set username = 'nouvelle_recrue', display_name = 'Nouvelle recrue',
         terms_accepted_at = '2099-12-31', age_attested_at = '2000-01-01', onboarded_at = '1999-01-01'
     where id = auth.uid()$q$,
  1, 'onboarding terminé'
);
select tests.ok(
  (select terms_accepted_at = now() and age_attested_at = now() and onboarded_at = now()
   from public.profiles where id = auth.uid()),
  'les dates d''acceptation, d''attestation d''âge et d''onboarding sont celles du serveur'
);
select tests.lives(
  $q$update public.profiles set age_attested_at = null where id = auth.uid()$q$,
  'tentative d''annuler l''attestation d''âge (sans effet)'
);
select tests.ok(
  (select age_attested_at = now() from public.profiles where id = auth.uid()),
  'l''attestation d''âge est définitive'
);
select tests.is(public.current_user_onboarded(), true, 'current_user_onboarded() = vrai après onboarding');
select tests.logout();
select tests.login('alice');
select tests.rows(
  format('select 1 from public.profiles where id = %L', tests.uid('newbie')),
  1, 'un profil onboardé devient visible des autres membres'
);
select tests.logout();

-- -----------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into public.posts (body, category) values ('Like-moi', 'discut') returning id as p_alice \gset
select tests.logout();
select tests.login('bob');
insert into public.post_likes (post_id) values (:'p_alice');
select tests.throws(
  format($q$insert into public.notifications (user_id, type) values (%L, 'post_like')$q$, tests.uid('alice')),
  '%permission denied%', 'impossible de fabriquer une notification'
);
select tests.affects(
  format('update public.notifications set read_at = now() where user_id = %L', tests.uid('alice')),
  0, 'impossible de marquer comme lues les notifications d''un autre'
);
select tests.affects(
  format('delete from public.notifications where user_id = %L', tests.uid('alice')),
  0, 'impossible de supprimer les notifications d''un autre'
);
select tests.logout();
select tests.login('alice');
select tests.affects('update public.notifications set read_at = now() where read_at is null', 1, 'le destinataire marque sa notification comme lue');
select tests.throws(
  $q$update public.notifications set type = 'friend_request'$q$,
  '%permission denied%', 'le type d''une notification n''est pas modifiable'
);
select tests.throws(
  format('update public.notifications set user_id = %L', tests.uid('bob')),
  '%permission denied%', 'le destinataire d''une notification n''est pas modifiable'
);
select tests.affects('delete from public.notifications', 1, 'le destinataire peut supprimer ses notifications');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Tables sans UPDATE : tentative directe
-- -----------------------------------------------------------------------------
select tests.login('alice');
insert into public.comments (post_id, body) values (:'p_alice', 'auto-commentaire') returning id as c_alice \gset
select tests.throws(
  format('update public.comments set body = %L where id = %L', 'modifié', :'c_alice'),
  '%permission denied%', 'un commentaire ne peut pas être modifié (supprimer puis recommenter)'
);
select tests.throws(
  format('update public.blocks set blocked_id = %L', tests.uid('bob')),
  '%permission denied%', 'un blocage n''est pas modifiable'
);
select tests.throws(
  format('update public.post_likes set user_id = %L', tests.uid('bob')),
  '%permission denied%', 'un like n''est pas modifiable'
);
select tests.throws(
  format('update public.friendships set addressee_id = %L', tests.uid('bob')),
  '%permission denied%', 'une demande d''ami n''est pas modifiable'
);
select tests.throws(
  'update public.offer_interests set user_id = auth.uid()',
  '%permission denied%', 'un « intéressé·e » n''est pas modifiable'
);
select tests.throws(
  format('update public.post_media set path = %L', tests.uid('alice') || '/' || gen_random_uuid() || '.jpg'),
  '%permission denied%', 'un média de post n''est pas modifiable'
);
select tests.logout();

rollback;
