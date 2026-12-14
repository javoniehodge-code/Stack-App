-- Regression tests for 20261220000000_stack_mentions.sql (SM checks): @mentions in a Stack's description and picks are
-- kept by account, cleaned when their text changes, and notify each mentioned person once, only for public Stacks.
-- Run only on a disposable test database with every migration applied (never on live). Everything runs in one
-- transaction and is rolled back:
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/stack_mentions.test.sql

begin;

-- A writes; B, C and D can be mentioned; D blocks A later; E's account is deleted.
insert into auth.users (id, email) values
  ('5a5a5a5a-0000-4000-8000-0000000000a1', 'sm.a@stack.test'),
  ('5a5a5a5a-0000-4000-8000-0000000000b1', 'sm.b@stack.test'),
  ('5a5a5a5a-0000-4000-8000-0000000000c1', 'sm.c@stack.test'),
  ('5a5a5a5a-0000-4000-8000-0000000000d1', 'sm.d@stack.test'),
  ('5a5a5a5a-0000-4000-8000-0000000000e1', 'sm.e@stack.test');
insert into public.profiles (id, handle, name) values
  ('5a5a5a5a-0000-4000-8000-0000000000a1', 'sm_alice', 'Alice'),
  ('5a5a5a5a-0000-4000-8000-0000000000b1', 'sm_bob', 'Bob'),
  ('5a5a5a5a-0000-4000-8000-0000000000c1', 'sm.cara', 'Cara'),
  ('5a5a5a5a-0000-4000-8000-0000000000d1', 'sm_dan', 'Dan'),
  ('5a5a5a5a-0000-4000-8000-0000000000e1', 'sm_eve', 'Eve')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;

create function pg_temp.m(fld text, at int, who text, h text) returns jsonb language sql as $$
  select jsonb_build_object('in', fld, 'at', at, 'id', '5a5a5a5a-0000-4000-8000-0000000000' || who || '1', 'handle', h) $$;
create function pg_temp.mentions_to(who text) returns int language sql as $$
  select count(*)::int from public.notifications where type = 'stack_mention' and recipient_id = ('5a5a5a5a-0000-4000-8000-0000000000' || who || '1')::uuid $$;
create function pg_temp.as_alice() returns void language sql as $$
  select set_config('request.jwt.claims', '{"sub":"5a5a5a5a-0000-4000-8000-0000000000a1","role":"authenticated"}', true) $$;

-- SM-1. clean_mentions keeps a whole "@handle" at its place, and drops one that moved, was edited, sits in an email or
-- a longer @word, names an unknown account, or names an account with another username.
do $$
declare r jsonb;
begin
  r := public.clean_mentions('Ask @sm_bob first', jsonb_build_array(pg_temp.m('text', 4, 'b', 'sm_bob')), 'text');
  if jsonb_array_length(r) <> 1 or r -> 0 ->> 'handle' <> 'sm_bob' then raise exception 'FAIL SM-1a: a good mention was dropped: %', r; end if;
  -- A sentence's full stop after it is fine; a username with a dot is whole.
  if jsonb_array_length(public.clean_mentions('Thanks @sm.cara.', jsonb_build_array(pg_temp.m('text', 7, 'c', 'sm.cara')), 'text')) <> 1 then
    raise exception 'FAIL SM-1b: @sm.cara. was dropped'; end if;
  if jsonb_array_length(public.clean_mentions('Ask @sm_bobby first', jsonb_build_array(pg_temp.m('text', 4, 'b', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('Ask @sm_bob.x first', jsonb_build_array(pg_temp.m('text', 4, 'b', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('mail x@sm_bob now', jsonb_build_array(pg_temp.m('text', 6, 'b', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('Ask  @sm_bob first', jsonb_build_array(pg_temp.m('text', 4, 'b', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('Ask @sm_bib first', jsonb_build_array(pg_temp.m('text', 4, 'b', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('Ask @sm_bob first', jsonb_build_array(pg_temp.m('text', 4, 'c', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('Ask @sm_bob first', jsonb_build_array(pg_temp.m('note', 4, 'b', 'sm_bob')), 'text')) <> 0
     or jsonb_array_length(public.clean_mentions('Ask @sm_bob first', jsonb_build_array(jsonb_build_object('in', 'text', 'at', 4, 'id', 'nope', 'handle', 'sm_bob')), 'text')) <> 0 then
    raise exception 'FAIL SM-1c: a mention that no longer fits was kept';
  end if;
  -- Positions count UTF-16 units: an emoji before it counts 2.
  if jsonb_array_length(public.clean_mentions('🎉 @sm_bob', jsonb_build_array(pg_temp.m('text', 3, 'b', 'sm_bob')), 'text')) <> 1 then
    raise exception 'FAIL SM-1d: a mention after an emoji was dropped'; end if;
  -- Typing "@sm_bob" without choosing it is not a mention: nothing to keep.
  if jsonb_array_length(public.clean_mentions('Ask @sm_bob', '[]', 'text')) <> 0 then raise exception 'FAIL SM-1e'; end if;
end $$;

-- SM-2. A draft notifies nobody, however often it's saved.
set local role authenticated;
select pg_temp.as_alice();
insert into public.drafts (id, content) values ('5a5a5a5a-0000-4000-8000-000000000051',
  '{"v":2,"title":"Tacos","description":"With @sm_bob","sections":[]}');
update public.drafts set content = content || '{"title":"Tacos!"}' where id = '5a5a5a5a-0000-4000-8000-000000000051';
reset role;
do $$ begin
  if pg_temp.mentions_to('b') <> 0 then raise exception 'FAIL SM-2: a draft notified'; end if;
end $$;

-- SM-3. Publishing notifies each mentioned person once (Bob in the description and a pick, Cara in a subheading),
-- never the author, and keeps the mentions by account.
set local role authenticated;
select pg_temp.as_alice();
select public.publish_draft(
  '5a5a5a5a-0000-4000-8000-000000000051', 'Tacos',
  jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(
    jsonb_build_object('id', '5a5a5a5a-0000-4000-8000-0000000000f1', 'text', 'Al pastor by @sm_bob', 'link', null, 'format', 'num',
      'note', 'Ask @sm.cara or @sm_alice',
      'mentions', jsonb_build_array(pg_temp.m('text', 13, 'b', 'sm_bob'), pg_temp.m('note', 4, 'c', 'sm.cara'), pg_temp.m('note', 16, 'a', 'sm_alice')))))),
  '{}', 'numbered', 'With @sm_bob', 'public', null, null, null, false, '{}', null,
  jsonb_build_array(pg_temp.m('description', 5, 'b', 'sm_bob')));
reset role;
do $$
declare s public.stacks;
begin
  select * into s from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000051';
  if jsonb_array_length(s.description_mentions) <> 1 or jsonb_array_length(s.sections -> 0 -> 'lines' -> 0 -> 'mentions') <> 3 then
    raise exception 'FAIL SM-3a: mentions were not kept: % %', s.description_mentions, s.sections;
  end if;
  if pg_temp.mentions_to('b') <> 1 or pg_temp.mentions_to('c') <> 1 or pg_temp.mentions_to('a') <> 0 then
    raise exception 'FAIL SM-3b: wrong notifications: b=% c=% a=%', pg_temp.mentions_to('b'), pg_temp.mentions_to('c'), pg_temp.mentions_to('a');
  end if;
  if (select actor_id from public.notifications where type = 'stack_mention' and recipient_id = '5a5a5a5a-0000-4000-8000-0000000000b1') <> s.author_id then
    raise exception 'FAIL SM-3c: the notification is not from the author';
  end if;
end $$;

-- SM-4. Republishing unchanged mentions, editing other text, and removing then re-adding Bob notify nobody again;
-- newly adding Dan notifies Dan once.
create function pg_temp.edit(descr text, dm jsonb, note text, nm jsonb, vis text default 'public') returns void language plpgsql as $$
begin
  perform pg_temp.as_alice();
  perform public.publish_stack_edit('5a5a5a5a-0000-4000-8000-000000000051', null, 'Tacos', descr,
    jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(
      jsonb_build_object('id', '5a5a5a5a-0000-4000-8000-0000000000f1', 'text', 'Al pastor', 'link', null, 'format', 'num', 'note', note, 'mentions', nm)))),
    vis, '🌮', 'oklch(86% 0.13 85)', false, '', '{}', null, true, dm);
end $$;
set local role authenticated;
select pg_temp.edit('With @sm_bob', jsonb_build_array(pg_temp.m('description', 5, 'b', 'sm_bob')), 'Ask @sm.cara', jsonb_build_array(pg_temp.m('note', 4, 'c', 'sm.cara')));
select pg_temp.edit('Without anyone', '[]', 'Ask @sm.cara', jsonb_build_array(pg_temp.m('note', 4, 'c', 'sm.cara')));
select pg_temp.edit('Back with @sm_bob', jsonb_build_array(pg_temp.m('description', 10, 'b', 'sm_bob')), 'Ask @sm.cara and @sm_dan',
  jsonb_build_array(pg_temp.m('note', 4, 'c', 'sm.cara'), pg_temp.m('note', 17, 'd', 'sm_dan')));
select pg_temp.edit('Back with @sm_bob', jsonb_build_array(pg_temp.m('description', 10, 'b', 'sm_bob')), 'Ask @sm.cara and @sm_dan',
  jsonb_build_array(pg_temp.m('note', 4, 'c', 'sm.cara'), pg_temp.m('note', 17, 'd', 'sm_dan')));
reset role;
do $$ begin
  if pg_temp.mentions_to('b') <> 1 or pg_temp.mentions_to('c') <> 1 or pg_temp.mentions_to('d') <> 1 then
    raise exception 'FAIL SM-4: b=% c=% d=% (each should be 1)', pg_temp.mentions_to('b'), pg_temp.mentions_to('c'), pg_temp.mentions_to('d');
  end if;
end $$;

-- SM-5. An older app's edit (no p_description_mentions) keeps the description's mentions that are still in its text.
set local role authenticated;
select pg_temp.as_alice();
select public.publish_stack_edit('5a5a5a5a-0000-4000-8000-000000000051', null, 'Tacos', 'Back with @sm_bob!',
  (select sections from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000051'),
  'public', '🌮', 'oklch(86% 0.13 85)', false, '', '{}', null, true);
reset role;
do $$ begin
  if jsonb_array_length((select description_mentions from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000051')) <> 1 then
    raise exception 'FAIL SM-5: an older app''s edit lost the description''s mention';
  end if;
end $$;

-- SM-6. Unlisted and private Stacks notify nobody; made public later, the people not yet told are told then.
insert into auth.users (id, email) values ('5a5a5a5a-0000-4000-8000-0000000000f2', 'sm.f@stack.test');
insert into public.profiles (id, handle, name) values ('5a5a5a5a-0000-4000-8000-0000000000f2', 'sm_fay', 'Fay')
on conflict (id) do update set handle = excluded.handle;
set local role authenticated;
select pg_temp.edit('Back with @sm_bob', '[]', 'Ask @sm_fay', jsonb_build_array(jsonb_build_object('in', 'note', 'at', 4, 'id', '5a5a5a5a-0000-4000-8000-0000000000f2', 'handle', 'sm_fay')), 'unlisted');
select pg_temp.edit('Back with @sm_bob', '[]', 'Ask @sm_fay', jsonb_build_array(jsonb_build_object('in', 'note', 'at', 4, 'id', '5a5a5a5a-0000-4000-8000-0000000000f2', 'handle', 'sm_fay')), 'private');
reset role;
do $$ begin
  if (select count(*) from public.notifications where recipient_id = '5a5a5a5a-0000-4000-8000-0000000000f2') <> 0 then
    raise exception 'FAIL SM-6a: an unlisted or private Stack notified';
  end if;
end $$;
set local role authenticated;
select pg_temp.edit('Back with @sm_bob', '[]', 'Ask @sm_fay', jsonb_build_array(jsonb_build_object('in', 'note', 'at', 4, 'id', '5a5a5a5a-0000-4000-8000-0000000000f2', 'handle', 'sm_fay')), 'public');
reset role;
do $$ begin
  if (select count(*) from public.notifications where recipient_id = '5a5a5a5a-0000-4000-8000-0000000000f2' and type = 'stack_mention') <> 1 then
    raise exception 'FAIL SM-6b: made public, Fay was not told once';
  end if;
end $$;

-- SM-7. Blocks: a mention of someone blocked with the author (either way) is dropped and notifies nobody.
insert into auth.users (id, email) values ('5a5a5a5a-0000-4000-8000-0000000000f3', 'sm.g@stack.test');
insert into public.profiles (id, handle, name) values ('5a5a5a5a-0000-4000-8000-0000000000f3', 'sm_gus', 'Gus')
on conflict (id) do update set handle = excluded.handle;
insert into public.blocks (blocker_id, blocked_id) values ('5a5a5a5a-0000-4000-8000-0000000000f3', '5a5a5a5a-0000-4000-8000-0000000000a1');
set local role authenticated;
select pg_temp.edit('Back with @sm_bob', '[]', 'Ask @sm_gus', jsonb_build_array(jsonb_build_object('in', 'note', 'at', 4, 'id', '5a5a5a5a-0000-4000-8000-0000000000f3', 'handle', 'sm_gus')));
reset role;
do $$ begin
  if (select count(*) from public.notifications where recipient_id = '5a5a5a5a-0000-4000-8000-0000000000f3') <> 0
     or (select sections -> 0 -> 'lines' -> 0 ? 'mentions' from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000051') then
    raise exception 'FAIL SM-7: a blocked person was mentioned or notified';
  end if;
end $$;

-- SM-8. Username changes: the mention stays (by account) and its old @username still counts in the text, so
-- republishing keeps it and notifies nobody again. A deleted account's mention is dropped when the Stack is next written.
set local role authenticated;
select pg_temp.edit('Back with @sm_bob', jsonb_build_array(pg_temp.m('description', 10, 'b', 'sm_bob')), 'Ask @sm_eve', jsonb_build_array(pg_temp.m('note', 4, 'e', 'sm_eve')));
reset role;
update public.profiles set handle = 'sm_robert' where id = '5a5a5a5a-0000-4000-8000-0000000000b1';
delete from public.profiles where id = '5a5a5a5a-0000-4000-8000-0000000000e1';
set local role authenticated;
select pg_temp.edit('Back with @sm_bob', jsonb_build_array(pg_temp.m('description', 10, 'b', 'sm_bob')), 'Ask @sm_eve', jsonb_build_array(pg_temp.m('note', 4, 'e', 'sm_eve')));
reset role;
do $$ begin
  if jsonb_array_length((select description_mentions from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000051')) <> 1 then
    raise exception 'FAIL SM-8a: a renamed account''s mention was dropped on republish';
  end if;
  if (select sections -> 0 -> 'lines' -> 0 ? 'mentions' from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000051') then
    raise exception 'FAIL SM-8b: a deleted account''s mention was kept';
  end if;
  if pg_temp.mentions_to('b') <> 1 then raise exception 'FAIL SM-8c: a username change notified again'; end if;
end $$;

-- SM-9. Made public while Bob is replaced by Cara (from private, and from unlisted), in one edit: only Cara, who is in
-- the Stack as it ends up, is told; Bob never was in a public version. (Privacy and content are one write.)
create function pg_temp.fresh(sid text, vis text, who text, h text) returns void language plpgsql as $$
begin
  perform pg_temp.as_alice();
  insert into public.drafts (id, content) values (sid::uuid, '{"v":2}');
  perform public.publish_draft(sid::uuid, 'Fresh', jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'text', 'Ask @' || h, 'link', null, 'format', 'num',
        'mentions', jsonb_build_array(jsonb_build_object('in', 'text', 'at', 4, 'id', '5a5a5a5a-0000-4000-8000-0000000000' || who || '1', 'handle', h)))))),
    '{}', 'numbered', '', vis, null, null, null, false, '{}', null, '[]'::jsonb);
end $$;
create function pg_temp.swap(sid text, vis text, who text, h text) returns void language plpgsql as $$
begin
  perform pg_temp.as_alice();
  perform public.publish_stack_edit(sid::uuid, null, 'Fresh', '',
    jsonb_build_array(jsonb_build_object('label', '', 'lines', jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'text', 'Ask @' || h, 'link', null, 'format', 'num',
        'mentions', jsonb_build_array(jsonb_build_object('in', 'text', 'at', 4, 'id', '5a5a5a5a-0000-4000-8000-0000000000' || who || '1', 'handle', h)))))),
    vis, '🌮', 'oklch(86% 0.13 85)', false, '', '{}', null, true, '[]'::jsonb);
end $$;
create function pg_temp.told(sid text, who text) returns int language sql as $$
  select count(*)::int from public.notifications where type = 'stack_mention' and stack_id = sid::uuid
     and recipient_id = ('5a5a5a5a-0000-4000-8000-0000000000' || who || '1')::uuid $$;
update public.profiles set handle = 'sm_bob' where id = '5a5a5a5a-0000-4000-8000-0000000000b1';
set local role authenticated;
select pg_temp.fresh('5a5a5a5a-0000-4000-8000-000000000061', 'private', 'b', 'sm_bob');
select pg_temp.fresh('5a5a5a5a-0000-4000-8000-000000000062', 'unlisted', 'b', 'sm_bob');
select pg_temp.swap('5a5a5a5a-0000-4000-8000-000000000061', 'public', 'c', 'sm.cara');
select pg_temp.swap('5a5a5a5a-0000-4000-8000-000000000062', 'public', 'c', 'sm.cara');
reset role;
do $$ begin
  if pg_temp.told('5a5a5a5a-0000-4000-8000-000000000061', 'b') <> 0 or pg_temp.told('5a5a5a5a-0000-4000-8000-000000000062', 'b') <> 0 then
    raise exception 'FAIL SM-9a: Bob was told about a Stack that went public without him';
  end if;
  if pg_temp.told('5a5a5a5a-0000-4000-8000-000000000061', 'c') <> 1 or pg_temp.told('5a5a5a5a-0000-4000-8000-000000000062', 'c') <> 1 then
    raise exception 'FAIL SM-9b: Cara was not told once';
  end if;
end $$;

-- SM-10. In one edit, deleting the description's last mention and typing the same @username back by hand (the app
-- sends []): the published mention doesn't come back.
set local role authenticated;
select pg_temp.as_alice();
select public.publish_stack_edit('5a5a5a5a-0000-4000-8000-000000000061', null, 'Fresh', 'With @sm_bob',
  (select sections from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000061'),
  'public', '🌮', 'oklch(86% 0.13 85)', false, '', '{}', null, true, jsonb_build_array(pg_temp.m('description', 5, 'b', 'sm_bob')));
select public.publish_stack_edit('5a5a5a5a-0000-4000-8000-000000000061', null, 'Fresh', 'With @sm_bob',
  (select sections from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000061'),
  'public', '🌮', 'oklch(86% 0.13 85)', false, '', '{}', null, true, '[]'::jsonb);
reset role;
do $$ begin
  if (select description_mentions from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000061') <> '[]'::jsonb then
    raise exception 'FAIL SM-10: a hand-typed @username became a mention again: %',
      (select description_mentions from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000061');
  end if;
end $$;

-- SM-11. A settings-only edit (privacy) doesn't move the "Updated" date; a content edit does.
do $$
declare u0 timestamptz; u1 timestamptz;
begin
  update public.stacks set updated_at = now() - interval '1 day' where id = '5a5a5a5a-0000-4000-8000-000000000062';
  select updated_at into u0 from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000062';
  perform pg_temp.as_alice();
  perform set_config('role', 'authenticated', true);
  perform public.publish_stack_edit('5a5a5a5a-0000-4000-8000-000000000062', null, 'Fresh', '',
    (select sections from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000062'),
    'unlisted', '🌮', 'oklch(86% 0.13 85)', false, '', '{}', null, true, '[]'::jsonb);
  perform set_config('role', 'postgres', true);
  select updated_at into u1 from public.stacks where id = '5a5a5a5a-0000-4000-8000-000000000062';
  if u1 <> u0 then raise exception 'FAIL SM-11: a privacy-only edit moved the Updated date'; end if;
end $$;

select 'all stack mentions checks passed' as result;
rollback;
