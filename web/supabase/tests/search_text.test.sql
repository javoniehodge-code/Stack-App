-- Regression tests for 20270102000000_search_text.sql (prepared search text in private.stack_search). Run only on a
-- disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/search_text.test.sql
-- Ranking itself is covered by search_relevance.test.sql, which must pass unchanged on top of this migration.

begin;

-- Backfill: every Stack that existed before this file has its row, matching what a fresh refresh computes.
do $$
begin
  assert not exists (select 1 from public.stacks s where not exists (select 1 from private.stack_search x where x.stack_id = s.id)),
    'every existing Stack has prepared search text';
end $$;
create temp table before_refresh as select * from private.stack_search;
select count(private.stack_search_refresh(id)::text) from public.stacks;
do $$
begin
  assert not exists (select * from before_refresh except select * from private.stack_search)
     and not exists (select * from private.stack_search except select * from before_refresh),
    'stored rows equal a fresh refresh';
end $$;

insert into auth.users (id, email) values
  ('5ed00000-0000-4000-8000-0000000000a1', 'sync.a@stack.test'),
  ('5ed00000-0000-4000-8000-0000000000a2', 'sync.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('5ed00000-0000-4000-8000-0000000000a1', 'syncauthor', 'Sync Author'),
  ('5ed00000-0000-4000-8000-0000000000a2', 'syncviewer', 'Sync Viewer')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;

create function pg_temp.found(q text) returns boolean language sql as $$
  select exists (select 1 from public.search_stacks(q) where id = '5ed00000-0000-4000-8000-000000000051') $$;
create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated')::text end, true) $$;

-- A new Stack, inserted as a draft (as the editor does), then published.
insert into public.stacks (id, author_id, title, description, sections, status, visibility)
values ('5ed00000-0000-4000-8000-000000000051', '5ed00000-0000-4000-8000-0000000000a1', 'Quillfeather walk',
        'Slow mornings', '[{"label":"Brunch","lines":[{"text":"Zorbleberry cafe","note":"Order the pancakes","format":"num","tags":["Kid-friendly"]}]}]',
        'draft', 'public');

do $$
begin
  assert exists (select 1 from private.stack_search where stack_id = '5ed00000-0000-4000-8000-000000000051'), 'row on insert';
  assert not pg_temp.found('zorbleberry'), 'a draft is not found';
end $$;

update public.stacks set status = 'published', published_at = now() where id = '5ed00000-0000-4000-8000-000000000051';

do $$
begin
  -- Every searched field, right after publishing.
  assert pg_temp.found('quillfeather'), 'title';
  assert pg_temp.found('slow mornings'), 'description';
  assert pg_temp.found('brunch'), 'section heading';
  assert pg_temp.found('zorbleberry'), 'pick heading';
  assert pg_temp.found('pancakes'), 'pick note';
  assert pg_temp.found('zorbleberry kid-friendly'), 'pick tag, same pick';
  assert pg_temp.found('@syncauthor'), 'creator handle';
end $$;

-- Edits take effect in the same transaction.
update public.stacks
   set title = 'Glimmerstone walk',
       description = 'Late nights',
       sections = '[{"label":"Dinner","lines":[{"text":"Wobblefig bistro","note":"","format":"num","tags":["Date night"]}]}]',
       location = 'Mooncrest Bay',
       categories = array['Food & Drink']
 where id = '5ed00000-0000-4000-8000-000000000051';
do $$
begin
  assert pg_temp.found('glimmerstone') and not pg_temp.found('quillfeather'), 'title edit';
  assert pg_temp.found('late nights') and not pg_temp.found('slow mornings'), 'description edit';
  assert pg_temp.found('dinner') and not pg_temp.found('brunch'), 'section heading edit';
  assert pg_temp.found('wobblefig date night') and not pg_temp.found('zorbleberry'), 'pick and tag edit';
  assert not pg_temp.found('wobblefig kid-friendly'), 'removed tag no longer matches';
  assert pg_temp.found('mooncrest bay'), 'location edit';
  assert pg_temp.found('wobblefig food'), 'category edit';
end $$;

-- Old Stack-level tags (stack_tags) too.
insert into public.stack_tags (stack_id, tag) values ('5ed00000-0000-4000-8000-000000000051', 'Snorkelwind');
do $$ begin assert pg_temp.found('snorkelwind'), 'stack_tags insert'; end $$;
delete from public.stack_tags where stack_id = '5ed00000-0000-4000-8000-000000000051';
do $$ begin assert not pg_temp.found('snorkelwind'), 'stack_tags delete'; end $$;

-- Creator renames are read live.
update public.profiles set name = 'Renamed Person', handle = 'syncrenamed' where id = '5ed00000-0000-4000-8000-0000000000a1';
do $$
begin
  assert pg_temp.found('@syncrenamed') and pg_temp.found('renamed person') and not pg_temp.found('@syncauthor'), 'creator rename';
end $$;

-- Visibility, moderation and blocking take effect at once (none of them is stored).
update public.stacks set visibility = 'unlisted' where id = '5ed00000-0000-4000-8000-000000000051';
do $$ begin assert not pg_temp.found('glimmerstone'), 'unlisted'; end $$;
update public.stacks set visibility = 'private' where id = '5ed00000-0000-4000-8000-000000000051';
do $$ begin assert not pg_temp.found('glimmerstone'), 'private'; end $$;
update public.stacks set visibility = 'public' where id = '5ed00000-0000-4000-8000-000000000051';
do $$ begin assert pg_temp.found('glimmerstone'), 'public again'; end $$;

set local session_replication_role = replica;  -- hidden_at is normally set only by the moderation tools
update public.stacks set hidden_at = now() where id = '5ed00000-0000-4000-8000-000000000051';
set local session_replication_role = origin;
do $$ begin assert not pg_temp.found('glimmerstone'), 'hidden Stack'; end $$;
set local session_replication_role = replica;
update public.stacks set hidden_at = null where id = '5ed00000-0000-4000-8000-000000000051';
update public.profiles set hidden_at = now() where id = '5ed00000-0000-4000-8000-0000000000a1';
set local session_replication_role = origin;
do $$ begin assert not pg_temp.found('glimmerstone'), 'hidden account'; end $$;
set local session_replication_role = replica;
update public.profiles set hidden_at = null where id = '5ed00000-0000-4000-8000-0000000000a1';
set local session_replication_role = origin;
do $$ begin assert pg_temp.found('glimmerstone'), 'visible again'; end $$;

insert into public.blocks (blocker_id, blocked_id) values
  ('5ed00000-0000-4000-8000-0000000000a2', '5ed00000-0000-4000-8000-0000000000a1');
do $$
begin
  assert pg_temp.found('glimmerstone'), 'signed out: not affected by the block';
  perform pg_temp.as_user('5ed00000-0000-4000-8000-0000000000a2');
  assert not pg_temp.found('glimmerstone'), 'blocker does not see it';
  perform pg_temp.as_user('5ed00000-0000-4000-8000-0000000000a1');
  assert pg_temp.found('glimmerstone'), 'the author still finds their own Stack';
  perform pg_temp.as_user(null);
end $$;

-- Deleting the Stack removes its row.
delete from public.stacks where id = '5ed00000-0000-4000-8000-000000000051';
do $$
begin
  assert not exists (select 1 from private.stack_search where stack_id = '5ed00000-0000-4000-8000-000000000051'), 'row deleted';
end $$;

-- The app's roles can't read the prepared text directly.
do $$
begin
  assert not has_table_privilege('anon', 'private.stack_search', 'select')
     and not has_table_privilege('authenticated', 'private.stack_search', 'select'), 'not readable by app roles';
end $$;

select 'search_text tests passed';
rollback;
