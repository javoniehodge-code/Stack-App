-- Regression tests for 20270121000000_team_inbox.sql (the Team inbox's read-only additions). Run only on a disposable
-- test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/team_inbox.test.sql
--
-- A writes a Stack and a comment; R1, R2, R3 report them; M is a reviewer.

begin;

insert into auth.users (id, email) values
  ('7e000000-0000-4000-8000-0000000000a1', 'ti.a@stack.test'),
  ('7e000000-0000-4000-8000-0000000000b1', 'ti.r1@stack.test'),
  ('7e000000-0000-4000-8000-0000000000b2', 'ti.r2@stack.test'),
  ('7e000000-0000-4000-8000-0000000000b3', 'ti.r3@stack.test'),
  ('7e000000-0000-4000-8000-0000000000f1', 'ti.m@stack.test');
insert into public.profiles (id, handle, name) values
  ('7e000000-0000-4000-8000-0000000000a1', 'tia', 'Ti A'),
  ('7e000000-0000-4000-8000-0000000000b1', 'tir1', 'Ti R1'),
  ('7e000000-0000-4000-8000-0000000000b2', 'tir2', 'Ti R2'),
  ('7e000000-0000-4000-8000-0000000000b3', 'tir3', 'Ti R3'),
  ('7e000000-0000-4000-8000-0000000000f1', 'tim', 'Ti M')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;
insert into public.stacks (id, author_id, title, status, sections, theme_color) values
  ('7e000000-0000-4000-8000-00000000005a', '7e000000-0000-4000-8000-0000000000a1', 'Ti Stack', 'published',
   '[{"label":null,"lines":[{"text":"One"}]}]', '#8fe0b8');
insert into public.comments (id, stack_id, author_id, body) values
  ('7e000000-0000-4000-8000-0000000000c0', '7e000000-0000-4000-8000-00000000005a', '7e000000-0000-4000-8000-0000000000a1', 'Ti comment');
select private.add_moderator('tim', 'test reviewer');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated')::text end, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated, anon;
create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then return true;
end $$;
grant execute on function pg_temp.refused(text) to authenticated, anon;

-- Reports: the Stack gets harassment (message), harassment (no message) and spam (message, newest); the comment one
-- report with no message.
set local role authenticated;
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000b1');
select public.submit_report('stack', '7e000000-0000-4000-8000-00000000005a', 'harassment', 'Mean to me');
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000b2');
select public.submit_report('stack', '7e000000-0000-4000-8000-00000000005a', 'harassment', null);
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000b3');
select public.submit_report('stack', '7e000000-0000-4000-8000-00000000005a', 'spam', 'Links to a store');
select public.submit_report('comment', '7e000000-0000-4000-8000-0000000000c0', 'other', null);
reset role;
update private.reports set created_at = created_at - interval '1 minute' * (case reporter_id
  when '7e000000-0000-4000-8000-0000000000b1' then 3 when '7e000000-0000-4000-8000-0000000000b2' then 2 else 0 end)
 where case_id in (select id from private.report_cases where target_id = '7e000000-0000-4000-8000-00000000005a');

-- 1. Not a reviewer (signed in or out): refused, as before; the new counts too.
set local role authenticated;
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000b1');
do $$ begin
  if not pg_temp.refused('select public.mod_inbox_counts()') then raise exception 'FAIL 1: a non-reviewer read the counts'; end if;
  if not pg_temp.refused('select public.mod_cases(null)') then raise exception 'FAIL 1: a non-reviewer read the cases'; end if;
end $$;
reset role;
set local role anon;
select pg_temp.as_user(null);
do $$ begin
  if not pg_temp.refused('select public.mod_inbox_counts()') then raise exception 'FAIL 1: signed out read the counts'; end if;
end $$;
reset role;

-- 2. A reviewer: the list rows carry the most common reason and the newest message; the comment has no message.
set local role authenticated;
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000f1');
do $$
declare
  cs jsonb := public.mod_cases(null);
  s  jsonb := (select x from jsonb_array_elements(cs) x where x ->> 'target_id' = '7e000000-0000-4000-8000-00000000005a');
  c  jsonb := (select x from jsonb_array_elements(cs) x where x ->> 'target_id' = '7e000000-0000-4000-8000-0000000000c0');
begin
  if s ->> 'top_reason' <> 'harassment' then raise exception 'FAIL 2: top reason %', s ->> 'top_reason'; end if;
  if s -> 'latest_message' ->> 'details' <> 'Links to a store' or s -> 'latest_message' ->> 'reason' <> 'spam' then
    raise exception 'FAIL 2: latest message %', s -> 'latest_message'; end if;
  if (s ->> 'report_count')::int <> 3 then raise exception 'FAIL 2: count %', s ->> 'report_count'; end if;
  if c -> 'latest_message' <> 'null'::jsonb then raise exception 'FAIL 2: comment message %', c -> 'latest_message'; end if;
  if c ->> 'top_reason' <> 'other' then raise exception 'FAIL 2: comment reason'; end if;
end $$;

-- 3. The open report carries the Stack's colour and the author's photo field; nothing reads as edited.
do $$
declare
  k uuid := (select (x ->> 'id')::uuid from jsonb_array_elements(public.mod_cases(null)) x where x ->> 'target_id' = '7e000000-0000-4000-8000-00000000005a');
  d jsonb;
begin
  d := public.mod_case(k);
  if d -> 'now' -> 'meta' ->> 'theme_color' <> '#8fe0b8' then raise exception 'FAIL 3: colour %', d -> 'now' -> 'meta'; end if;
  if not (d -> 'now' -> 'meta' ? 'owner_photo') then raise exception 'FAIL 3: no owner_photo'; end if;
  if d ->> 'state' <> 'live' then raise exception 'FAIL 3: state %', d ->> 'state'; end if;
  if exists (select 1 from jsonb_array_elements(d -> 'reports') r where (r ->> 'edited_since')::boolean) then raise exception 'FAIL 3: edited'; end if;
end $$;

-- 4. Counts: open reports (New and In review) and new feedback; a dismissed case leaves the count.
do $$
declare
  before jsonb := public.mod_inbox_counts();
  k uuid := (select (x ->> 'id')::uuid from jsonb_array_elements(public.mod_cases(null)) x where x ->> 'target_id' = '7e000000-0000-4000-8000-0000000000c0');
  after jsonb;
begin
  if (before ->> 'reports')::int < 2 then raise exception 'FAIL 4: reports %', before; end if;
  perform public.mod_set_status(k, 'dismissed');
  after := public.mod_inbox_counts();
  if (after ->> 'reports')::int <> (before ->> 'reports')::int - 1 then raise exception 'FAIL 4: % -> %', before, after; end if;
  if (after ->> 'feedback')::int <> jsonb_array_length(public.mod_feedback('new')) then raise exception 'FAIL 4: feedback'; end if;
end $$;
reset role;

-- 5. Still nobody can call target_now through the API.
do $$ begin
  if has_function_privilege('authenticated', 'private.target_now(text, uuid)', 'execute') then raise exception 'FAIL 5: target_now open'; end if;
  if has_function_privilege('anon', 'public.mod_inbox_counts()', 'execute') then raise exception 'FAIL 5: anon can call counts'; end if;
end $$;

select 'team_inbox: all checks passed' as result;
rollback;
