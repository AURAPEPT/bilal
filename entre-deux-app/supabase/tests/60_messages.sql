-- =============================================================================
-- Scénario 60 : messagerie — 1:1 entre amis uniquement, groupes, lecture
-- réservée aux membres, départs, colonnes protégées
-- =============================================================================
\set ON_ERROR_STOP on
set client_min_messages = notice;
begin;

select tests.create_user('alice');
select tests.create_user('bob');
select tests.create_user('carol');
select tests.create_user('dave');
select tests.create_user('eve');

-- alice est amie de bob, carol et dave ; bob et carol ne sont pas amis ; eve n'est amie de personne.
insert into public.friendships (requester_id, addressee_id, status, responded_at)
values
  (tests.uid('alice'), tests.uid('bob'), 'accepted', now()),
  (tests.uid('alice'), tests.uid('carol'), 'accepted', now()),
  (tests.uid('dave'), tests.uid('alice'), 'accepted', now());

select tests.uid('alice') || '/' || gen_random_uuid() || '.jpg' as alice_img \gset
select tests.uid('bob') || '/' || gen_random_uuid() || '.jpg' as bob_img \gset
-- Fichiers vérifiés par le serveur (registre des médias, migration 8).
select tests.verify_media('message-media', :'alice_img');
select tests.verify_media('message-media', :'bob_img');

-- -----------------------------------------------------------------------------
-- Conversations 1:1
-- -----------------------------------------------------------------------------
select tests.login('alice');
select public.get_or_create_dm(tests.uid('bob')) as dm \gset
select tests.is(public.get_or_create_dm(tests.uid('bob')), :'dm'::uuid, 'get_or_create_dm renvoie la même conversation');
select tests.throws(
  format('select public.get_or_create_dm(%L)', tests.uid('eve')),
  'not_friends', 'DM interdit entre non-amis'
);
select tests.throws('select public.get_or_create_dm(auth.uid())', 'invalid_target', 'DM avec soi-même refusé');
select tests.throws('select public.get_or_create_dm(null)', 'invalid_target', 'DM sans destinataire refusé');
select tests.throws(
  $q$insert into public.conversations (is_group, title) values (true, 'En direct')$q$,
  '%permission denied%', 'création directe de conversation interdite'
);
select tests.throws(
  format('insert into public.conversation_members (conversation_id, user_id) values (%L, %L)', :'dm', tests.uid('carol')),
  '%permission denied%', 'ajout direct d''un membre interdit'
);
insert into public.messages (conversation_id, body) values (:'dm', 'Salut bob, ça avance la recherche ?') returning id as m_alice \gset
select tests.ok(
  (select last_message_at is not null from public.conversations where id = :'dm'),
  'last_message_at mis à jour par trigger'
);
select tests.ok(
  (select last_read_at is not null from public.conversation_members where conversation_id = :'dm' and user_id = auth.uid()),
  'l''expéditeur a « lu » sa conversation'
);
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', '   '),
  '%messages_not_empty%', 'message vide refusé'
);
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', repeat('a', 2001)),
  '%messages_body_length%', 'message de plus de 2000 caractères refusé'
);
select tests.throws(
  format('insert into public.messages (conversation_id, media_path, media_kind) values (%L, %L, %L)', :'dm', :'bob_img', 'image'),
  '%row-level security%', 'photo hors de son dossier refusée'
);
select tests.throws(
  format('insert into public.messages (conversation_id, media_path, media_kind) values (%L, %L, %L)',
         :'dm', tests.uid('alice') || '/' || gen_random_uuid() || '.mp4', 'video'),
  '%messages_media_format%', 'vidéo refusée en message (photos uniquement)'
);
select tests.throws(
  format('insert into public.messages (conversation_id, media_path) values (%L, %L)', :'dm', :'alice_img'),
  '%messages_media_consistency%', 'media_path sans media_kind refusé'
);
insert into public.messages (conversation_id, media_path, media_kind) values (:'dm', :'alice_img', 'image');
select tests.logout();

select tests.login('bob');
select tests.is(public.get_or_create_dm(tests.uid('alice')), :'dm'::uuid, 'les deux amis obtiennent la même conversation 1:1');
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'dm'), 2, 'bob lit les messages de la conversation');
select tests.throws(
  format('insert into public.messages (conversation_id, sender_id, body) values (%L, %L, %L)', :'dm', tests.uid('alice'), 'usurpation'),
  '%row-level security%', 'impossible d''envoyer un message au nom de quelqu''un d''autre'
);
select tests.throws(
  format('update public.messages set body = %L where id = %L', 'modifié', :'m_alice'),
  '%permission denied%', 'un message ne peut pas être modifié'
);
select tests.affects(
  format('delete from public.messages where id = %L', :'m_alice'),
  0, 'impossible de supprimer le message de quelqu''un d''autre'
);
select public.mark_conversation_read(:'dm');
select tests.ok(
  (select last_read_at is not null from public.conversation_members where conversation_id = :'dm' and user_id = auth.uid()),
  'mark_conversation_read renseigne last_read_at'
);
select tests.affects(
  format('update public.conversation_members set last_read_at = now() where conversation_id = %L and user_id = %L',
         :'dm', tests.uid('alice')),
  0, 'impossible de modifier la ligne de lecture d''un autre membre'
);
select tests.throws(
  format($q$update public.conversation_members set role = 'admin' where conversation_id = %L and user_id = auth.uid()$q$, :'dm'),
  '%permission denied%', 'le rôle dans une conversation n''est pas modifiable'
);
select tests.throws(
  format($q$update public.conversations set title = 'pirate' where id = %L$q$, :'dm'),
  '%permission denied%', 'une conversation n''est pas modifiable directement'
);
insert into public.messages (conversation_id, body) values (:'dm', 'Oui, j''ai un entretien jeudi !');
select tests.logout();

-- carol n'est pas membre de la conversation alice-bob
select tests.login('carol');
select tests.rows(format('select 1 from public.conversations where id = %L', :'dm'), 0, 'un non-membre ne voit pas la conversation');
select tests.rows(format('select 1 from public.conversation_members where conversation_id = %L', :'dm'), 0, 'un non-membre ne voit pas les membres');
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'dm'), 0, 'un non-membre ne lit aucun message');
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'je m''incruste'),
  '%row-level security%', 'un non-membre ne peut pas écrire dans la conversation'
);
select tests.throws(format('select public.mark_conversation_read(%L)', :'dm'), 'not_found', 'mark_conversation_read : non-membre => not_found');
select tests.throws(format('select public.leave_conversation(%L)', :'dm'), 'not_found', 'leave_conversation : non-membre => not_found');
select tests.throws(
  format('select public.add_group_chat_members(%L, array[%L]::uuid[])', :'dm', tests.uid('alice')),
  'invalid_conversation', 'impossible d''ajouter des membres à une conversation 1:1 / dont on n''est pas membre'
);
select tests.is(public.is_conversation_member(:'dm', tests.uid('alice')), null::boolean, 'is_conversation_member ne répond pas pour un tiers');
select tests.is(public.can_send_message(:'dm'), false, 'can_send_message = faux pour un non-membre');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Réintégration : alice quitte la conversation 1:1, bob écrit, alice revient
-- -----------------------------------------------------------------------------
select tests.login('alice');
select public.leave_conversation(:'dm');
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'dm'), 0, 'après départ : plus de lecture');
select tests.logout();
select tests.login('bob');
insert into public.messages (conversation_id, body) values (:'dm', 'Tu es là ?');
select tests.logout();
select tests.login('alice');
select tests.rows(
  format('select 1 from public.messages where conversation_id = %L', :'dm'),
  4, 'un nouveau message réintègre l''autre personne dans la conversation 1:1'
);
select tests.logout();

-- Fin d'amitié : l'historique reste lisible, plus d'envoi.
select tests.login('bob');
delete from public.friendships where tests.uid('alice') in (requester_id, addressee_id);
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'dm', 'toujours amis ?'),
  '%row-level security%', 'plus amis : envoi en 1:1 refusé'
);
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'dm'), 4, 'plus amis : l''historique reste lisible');
select tests.logout();

-- -----------------------------------------------------------------------------
-- Groupes de discussion
-- -----------------------------------------------------------------------------
select tests.login('alice');
select tests.throws(
  format('select public.create_group_chat(%L, array[%L]::uuid[])', 'Duo', tests.uid('carol')),
  'invalid_members', 'un groupe compte au moins 2 autres membres'
);
select tests.throws(
  format('select public.create_group_chat(%L, array[%L, %L]::uuid[])', 'Avec eve', tests.uid('carol'), tests.uid('eve')),
  'not_friends', 'un groupe ne peut contenir que des amis du créateur'
);
select tests.throws(
  format('select public.create_group_chat(%L, array[%L, %L]::uuid[])', 'Avec bob', tests.uid('carol'), tests.uid('bob')),
  'not_friends', 'plus amis avec bob : impossible de l''ajouter'
);
select tests.throws(
  format('select public.create_group_chat(%L, array[%L, %L]::uuid[])', repeat('t', 51), tests.uid('carol'), tests.uid('dave')),
  '%conversations_title_length%', 'titre de groupe de plus de 50 caractères refusé'
);
select tests.throws(
  'select public.create_group_chat(''Foule'', array(select gen_random_uuid() from generate_series(1, 50)))',
  'invalid_members', 'un groupe compte au plus 49 autres membres'
);
select public.create_group_chat('Team taff', array[tests.uid('carol'), tests.uid('dave'), tests.uid('carol')]) as grp \gset
select tests.rows(
  format($q$select 1 from public.conversation_members where conversation_id = %L and user_id = auth.uid() and role = 'admin'$q$, :'grp'),
  1, 'le créateur est admin du groupe'
);
select tests.rows(
  format('select 1 from public.conversation_members where conversation_id = %L', :'grp'),
  3, 'membres dédoublonnés : alice, carol, dave'
);
insert into public.messages (conversation_id, body) values (:'grp', 'Bienvenue dans la team !');
select tests.logout();

select tests.login('carol');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'conversation_added' and entity_id = %L$q$, :'grp'),
  1, 'carol est notifiée de son ajout au groupe'
);
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'grp'), 1, 'un membre du groupe lit les messages');
insert into public.messages (conversation_id, body) values (:'grp', 'Merci !');
select tests.throws(
  format('select public.add_group_chat_members(%L, array[%L]::uuid[])', :'grp', tests.uid('eve')),
  'not_friends', 'un membre ne peut ajouter que ses propres amis'
);
select tests.throws(
  format('select public.add_group_chat_members(%L, array[%L]::uuid[])', :'grp', tests.uid('dave')),
  'invalid_members', 'ajouter quelqu''un de déjà membre : invalid_members'
);
select tests.logout();

select tests.login('eve');
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'grp'), 0, 'un non-membre ne lit pas le groupe');
select tests.rows(format('select 1 from public.conversations where id = %L', :'grp'), 0, 'un non-membre ne voit pas le groupe');
select tests.throws(
  format('insert into public.messages (conversation_id, body) values (%L, %L)', :'grp', 'coucou'),
  '%row-level security%', 'un non-membre ne peut pas écrire dans le groupe'
);
select tests.throws(
  format('select public.add_group_chat_members(%L, array[%L]::uuid[])', :'grp', tests.uid('eve')),
  'invalid_conversation', 'un non-membre ne peut pas s''ajouter au groupe'
);
select tests.logout();

-- Départs : notification nettoyée, promotion d'un admin, suppression du groupe vide.
select tests.login('carol');
select public.leave_conversation(:'grp');
select tests.rows(format('select 1 from public.messages where conversation_id = %L', :'grp'), 0, 'après départ : plus de lecture du groupe');
select tests.rows(
  format($q$select 1 from public.notifications where type = 'conversation_added' and entity_id = %L$q$, :'grp'),
  0, 'après départ : la notification d''ajout disparaît'
);
select tests.logout();
select tests.login('alice');
select public.leave_conversation(:'grp');
select tests.logout();
select tests.login('dave');
select tests.rows(
  format($q$select 1 from public.conversation_members where conversation_id = %L and user_id = auth.uid() and role = 'admin'$q$, :'grp'),
  1, 'départ du dernier admin : un membre restant est promu admin'
);
select public.leave_conversation(:'grp');
select tests.logout();
select tests.ok(not exists (select 1 from public.conversations where id = :'grp'), 'groupe vide supprimé');

-- -----------------------------------------------------------------------------
-- Groupe plein (50 membres)
-- -----------------------------------------------------------------------------
do $$
begin
  for i in 1..48 loop
    perform tests.create_user('membre' || i);
    insert into public.friendships (requester_id, addressee_id, status, responded_at)
    values (tests.uid('alice'), tests.uid('membre' || i), 'accepted', now());
  end loop;
end;
$$;
select tests.login('alice');
select public.create_group_chat(
  'Grande team',
  array(select id from tests.users where name like 'membre%') || tests.uid('dave')
) as big \gset
select tests.rows(format('select 1 from public.conversation_members where conversation_id = %L', :'big'), 50, 'groupe de 50 membres créé');
select tests.throws(
  format('select public.add_group_chat_members(%L, array[%L]::uuid[])', :'big', tests.uid('carol')),
  'too_many_members', 'impossible de dépasser 50 membres'
);
select tests.logout();

rollback;
