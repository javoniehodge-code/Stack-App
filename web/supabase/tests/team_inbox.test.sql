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

-- 6. Hide + Resolved is one step (Javonie, Dec 29). Each block below stands for one API request: a request that fails
--    is rolled back whole, as PostgREST does. A test-only trigger makes the move to Resolved fail, so the failure lands
--    between hiding and resolving.
insert into public.stacks (id, author_id, title, status, sections) values
  ('7e000000-0000-4000-8000-00000000005b', '7e000000-0000-4000-8000-0000000000a1', 'Ti Stack Two', 'published', '[{"label":null,"lines":[{"text":"One"}]}]'),
  ('7e000000-0000-4000-8000-00000000005c', '7e000000-0000-4000-8000-0000000000a1', 'Ti Stack Three', 'published', '[{"label":null,"lines":[{"text":"One"}]}]');
set local role authenticated;
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000b1');
select public.submit_report('stack', '7e000000-0000-4000-8000-00000000005b', 'spam', 'Two');
select public.submit_report('stack', '7e000000-0000-4000-8000-00000000005c', 'spam', 'Three');
reset role;
create function pg_temp.no_resolve() returns trigger language plpgsql as $$
begin
  if new.status = 'resolved' and old.status <> 'resolved' then raise exception 'test: resolving fails'; end if;
  return new;
end $$;
create trigger ti_no_resolve before update on private.report_cases for each row execute function pg_temp.no_resolve();
create function pg_temp.case_of(t uuid) returns uuid language sql security definer as $$ select id from private.report_cases where target_id = t $$;
grant execute on function pg_temp.case_of(uuid) to authenticated;
create function pg_temp.hidden(t uuid) returns boolean language sql security definer as $$ select hidden_at is not null from public.stacks where id = t $$;
grant execute on function pg_temp.hidden(uuid) to authenticated;
create function pg_temp.status(t uuid) returns text language sql security definer as $$ select status from private.report_cases where target_id = t $$;
grant execute on function pg_temp.status(uuid) to authenticated;
create function pg_temp.hides(t uuid) returns bigint language sql security definer as $$
  select count(*) from private.moderation_actions where target_id = t and action = 'hide' $$;
grant execute on function pg_temp.hides(uuid) to authenticated;

set local role authenticated;
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000f1');
-- 6a. The old way, two requests: the first (hide) goes through, the second (resolve) fails, and the Stack is left
--     hidden with its report still open. This is the problem the combined step removes.
do $$ begin perform public.mod_set_hidden(pg_temp.case_of('7e000000-0000-4000-8000-00000000005b'), true, 'Spam links'); end $$;
do $$ begin
  perform public.mod_set_status(pg_temp.case_of('7e000000-0000-4000-8000-00000000005b'), 'resolved');
  raise exception 'FAIL 6a: resolving should have failed';
exception when others then
  if sqlerrm <> 'test: resolving fails' then raise; end if;
end $$;
do $$ begin
  if not pg_temp.hidden('7e000000-0000-4000-8000-00000000005b') or pg_temp.status('7e000000-0000-4000-8000-00000000005b') = 'resolved' then
    raise exception 'FAIL 6a: the failure injection did not land between the steps'; end if;
end $$;
-- 6b. The combined step: the same failure undoes the hide too. Nothing changes and nothing is logged.
do $$ begin
  perform public.mod_hide_and_resolve(pg_temp.case_of('7e000000-0000-4000-8000-00000000005c'), 'Spam links');
  raise exception 'FAIL 6b: the combined step should have failed';
exception when others then
  if sqlerrm <> 'test: resolving fails' then raise; end if;
end $$;
do $$ begin
  if pg_temp.hidden('7e000000-0000-4000-8000-00000000005c') then raise exception 'FAIL 6b: hidden although resolving failed'; end if;
  if pg_temp.status('7e000000-0000-4000-8000-00000000005c') <> 'new' then raise exception 'FAIL 6b: status %', pg_temp.status('7e000000-0000-4000-8000-00000000005c'); end if;
  if pg_temp.hides('7e000000-0000-4000-8000-00000000005c') <> 0 then raise exception 'FAIL 6b: a hide was logged'; end if;
end $$;
reset role;
drop trigger ti_no_resolve on private.report_cases;

-- 6c. Without the failure: hidden and Resolved together, both in the history, with the reason.
set local role authenticated;
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000f1');
select public.mod_hide_and_resolve(pg_temp.case_of('7e000000-0000-4000-8000-00000000005c'), 'Spam links');
do $$ begin
  if not pg_temp.hidden('7e000000-0000-4000-8000-00000000005c') or pg_temp.status('7e000000-0000-4000-8000-00000000005c') <> 'resolved' then
    raise exception 'FAIL 6c: not hidden and resolved'; end if;
  if pg_temp.hides('7e000000-0000-4000-8000-00000000005c') <> 1 then raise exception 'FAIL 6c: hide not logged once'; end if;
end $$;
-- 6d. A missing reason is refused, and nothing changes.
do $$ begin
  if not pg_temp.refused($q$select public.mod_hide_and_resolve(pg_temp.case_of('7e000000-0000-4000-8000-00000000005a'), ' ')$q$) then
    raise exception 'FAIL 6d: no reason accepted'; end if;
  if pg_temp.hidden('7e000000-0000-4000-8000-00000000005a') then raise exception 'FAIL 6d: hidden without a reason'; end if;
end $$;
-- 6e. Not a reviewer: refused.
select pg_temp.as_user('7e000000-0000-4000-8000-0000000000b1');
do $$ begin
  if not pg_temp.refused($q$select public.mod_hide_and_resolve(pg_temp.case_of('7e000000-0000-4000-8000-00000000005a'), 'Not mine to hide')$q$) then
    raise exception 'FAIL 6e: a non-reviewer hid it'; end if;
end $$;
reset role;

-- 5. Still nobody can call target_now through the API.
do $$ begin
  if has_function_privilege('authenticated', 'private.target_now(text, uuid)', 'execute') then raise exception 'FAIL 5: target_now open'; end if;
  if has_function_privilege('anon', 'public.mod_inbox_counts()', 'execute') then raise exception 'FAIL 5: anon can call counts'; end if;
  if has_function_privilege('anon', 'public.mod_hide_and_resolve(uuid, text)', 'execute') then raise exception 'FAIL 5: anon can hide'; end if;
end $$;

select 'team_inbox: all checks passed' as result;
rollback;
