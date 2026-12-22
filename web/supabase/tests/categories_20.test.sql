-- Regression tests for 20261229000000_categories_20.sql, 20261230000000_categories_20_final.sql (Explore pack § 1, 3, 4)
-- and 20270107000000_themes_20_only.sql. Run only on a disposable test
-- database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/categories_20.test.sql

begin;

insert into auth.users (id, email) values ('c2020202-0000-4000-8000-0000000000a1', 'cats.a@stack.test');
insert into public.profiles (id, handle, name) values ('c2020202-0000-4000-8000-0000000000a1', 'catsa', 'Cats A');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'c2020202-0000-4000-8000-0000000000a1', true);

create function pg_temp.draft(n int) returns uuid language sql as $$
  insert into public.drafts (id, content) values (('c2020202-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '{}') returning id $$;
create function pg_temp.picks() returns jsonb language sql as $$ select '[{"label":"","lines":[{"text":"A pick","format":"num"}]}]'::jsonb $$;
create function pg_temp.publish(n int, emoji text, color text, cats text[]) returns uuid language sql as $$
  select public.publish_draft(pg_temp.draft(n), 'T' || n, pg_temp.picks(), null, 'numbered', '', 'public', '', emoji, color, false, cats) $$;
create function pg_temp.refused(n int, emoji text, color text, cats text[], msg text) returns boolean language plpgsql as $$
begin
  perform pg_temp.publish(n, emoji, color, cats);
  return false;
exception when invalid_parameter_value then
  return sqlerrm like '%' || msg || '%';
end $$;

-- 1. The lists: 20 emoji (Sports is the three balls), 8 colours, 20 categories.
do $$ begin
  assert cardinality(public.theme_emojis()) = 20, 'theme_emojis has 20';
  assert '⚾🏈🏀' = any (public.theme_emojis()), 'Sports emoji is offered';
  assert cardinality(public.theme_colors()) = 8, 'theme_colors has 8';
  assert cardinality(public.stack_categories_list()) = 20, '20 categories';
end $$;

-- 2. A new Stack takes the new lists: Sports with its cluster, two new categories.
do $$
declare r public.stacks; v_id uuid;
begin
  v_id := pg_temp.publish(1, '⚾🏈🏀', '#ff9ecb', array['Sports', 'Film, TV & Audio']);
  select * into r from public.stacks s where s.id = v_id;
  assert r.theme_emoji = '⚾🏈🏀' and r.theme_color = '#ff9ecb' and r.categories = array['Sports', 'Film, TV & Audio'], 'kept';
end $$;

-- 3. Old emoji, old colours and old category names are refused on a new Stack.
do $$ begin
  assert pg_temp.refused(2, '☕', '#f6c45d', '{}', 'theme emoji'), 'old emoji refused';
  assert pg_temp.refused(3, '🎨', 'oklch(86% 0.13 85)', '{}', 'theme colours'), 'old colour refused';
  assert pg_temp.refused(4, '🎨', '#f6c45d', array['Technology'], 'categories'), 'old category refused';
end $$;

-- 4. Only the 20 are allowed on a Stack (20270107000000_themes_20_only): the table refuses an old emoji, and an edit
-- can't pick one.
reset role;
do $$ begin
  insert into public.stacks (id, author_id, title, sections, status, theme_emoji, theme_color, slug)
  values ('c2020202-0000-4000-8000-0000000000b9', 'c2020202-0000-4000-8000-0000000000a1', 'Coffee', pg_temp.picks(), 'published', '☕', '#ffb199', 'coffee-c9');
  assert false, 'old emoji in the table refused';
exception when check_violation then null;
end $$;
insert into public.stacks (id, author_id, title, sections, status, theme_emoji, theme_color, slug)
values ('c2020202-0000-4000-8000-0000000000b1', 'c2020202-0000-4000-8000-0000000000a1', 'Coffee', pg_temp.picks(), 'published', '🍜', '#ffb199', 'coffee-c2');
set local role authenticated;
do $$
declare v timestamptz;
begin
  select edited_at into v from public.stacks where id = 'c2020202-0000-4000-8000-0000000000b1';
  begin
    perform public.publish_stack_edit('c2020202-0000-4000-8000-0000000000b1', v, 'Coffee', '', pg_temp.picks(), 'public', '☕', '#ffb199', false, '', '{}');
    assert false, 'an old emoji on edit is refused';
  exception when invalid_parameter_value then null;
  end;
  perform public.publish_stack_edit('c2020202-0000-4000-8000-0000000000b1', v, 'Coffee', '', pg_temp.picks(), 'public', '⚾🏈🏀', '#ffb199', false, '', '{}');
  assert (select theme_emoji from public.stacks where id = 'c2020202-0000-4000-8000-0000000000b1') = '⚾🏈🏀', 'edit to one of the 20';
end $$;

-- 5. Lists take the 20 emoji and the 8 colours, and refuse anything else.
do $$ begin
  perform public.create_bucket('Trips', '✈️', '#a9c7ff');
  perform public.create_bucket('Games', '⚾🏈🏀', '#ff9ecb');
  begin
    perform public.create_bucket('Old', '✈️', 'oklch(84% 0.09 260)');
    assert false, 'old list colour refused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.create_bucket('Old', '🎤', '#a9c7ff');
    assert false, 'old list emoji refused';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 6. The switch's leftovers are gone.
reset role;
do $$ begin
  assert to_regprocedure('public.old_theme_emojis()') is null, 'old_theme_emojis dropped';
  assert to_regprocedure('private.color_8(text)') is null and to_regprocedure('private.categories_20(text[])') is null, 'mapping functions dropped';
  assert not exists (select 1 from pg_trigger where tgname in ('stacks_categories_20', 'buckets_color_8')), 'old-value triggers dropped';
end $$;

select 'categories_20 tests passed';
rollback;
