-- Regression tests for 20261231000000_reports_moderation.sql (reports and the moderation inbox). Run only on a
-- disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/reports_moderation.test.sql
--
-- A owns the Stacks and a comment; B, C and E report; M is a reviewer.

begin;

insert into auth.users (id, email) values
  ('4e900000-0000-4000-8000-0000000000a1', 'rep.a@stack.test'),
  ('4e900000-0000-4000-8000-0000000000b1', 'rep.b@stack.test'),
  ('4e900000-0000-4000-8000-0000000000c1', 'rep.c@stack.test'),
  ('4e900000-0000-4000-8000-0000000000e1', 'rep.e@stack.test'),
  ('4e900000-0000-4000-8000-0000000000f1', 'rep.m@stack.test');
insert into public.profiles (id, handle, name) values
  ('4e900000-0000-4000-8000-0000000000a1', 'repa', 'Rep A'),
  ('4e900000-0000-4000-8000-0000000000b1', 'repb', 'Rep B'),
  ('4e900000-0000-4000-8000-0000000000c1', 'repc', 'Rep C'),
  ('4e900000-0000-4000-8000-0000000000e1', 'repe', 'Rep E'),
  ('4e900000-0000-4000-8000-0000000000f1', 'repm', 'Rep M')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;
-- S1: the reported Stack (public, category "Food"); S2: A's private Stack; R1..R11: for the rate limit.
insert into public.stacks (id, author_id, title, sections, status, visibility, categories) values
  ('4e900000-0000-4000-8000-000000000051', '4e900000-0000-4000-8000-0000000000a1', 'Zebra snacks',
   '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public', '{"Food & Drink"}'),
  ('4e900000-0000-4000-8000-000000000052', '4e900000-0000-4000-8000-0000000000a1', 'Private one',
   '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'private', '{}');
insert into public.stacks (id, author_id, title, sections, status, visibility)
select ('4e900000-0000-4000-8000-0000000006' || lpad(i::text, 2, '0'))::uuid, '4e900000-0000-4000-8000-0000000000a1', 'Rate ' || i,
       '[{"label":"","lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public'
  from generate_series(1, 11) i;
insert into public.comments (id, stack_id, author_id, body) values
  ('4e900000-0000-4000-8000-000000000071', '4e900000-0000-4000-8000-000000000051', '4e900000-0000-4000-8000-0000000000a1', 'A rude comment');
select private.add_moderator('@RepM', 'test reviewer');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated')::text end, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated, anon;
create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when insufficient_privilege then return true;
end $$;
grant execute on function pg_temp.denied(text) to authenticated, anon;
-- Visible to the current role: Stack S1 by RLS, by can_open_stack, in search, in its category and its Explore count.
create function pg_temp.s1_seen() returns text language sql as $$
  select concat_ws(',',
    case when exists (select 1 from public.stacks where id = '4e900000-0000-4000-8000-000000000051') then 'rls' end,
    case when exists (select 1 from public.search_stacks('Zebra')) then 'search' end,
    case when exists (select 1 from public.category_stacks('Food & Drink') x where x.id = '4e900000-0000-4000-8000-000000000051') then 'category' end,
    case when (select total from public.explore_categories(array['Food & Drink'])) > 0 then 'explore' end) $$;
grant execute on function pg_temp.s1_seen() to authenticated, anon;
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon;

-- 1. Signed out: can't report; nobody but a reviewer reaches the inbox, the tables or the actions.
set local role anon;
select pg_temp.as_user(null);
do $$ begin
  if not pg_temp.denied($q$select public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'spam')$q$) then
    raise exception 'FAIL 1: signed out could report';
  end if;
  if not pg_temp.denied('select public.mod_cases()') or not pg_temp.denied('select count(*) from private.reports') then
    raise exception 'FAIL 1: signed out reached the inbox';
  end if;
end $$;

-- 2. B reports S1: received; again: already. C reports it too. One case, two reports. Own and unseen: refused.
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
do $$ declare r text; begin
  r := public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'spam', '  Selling knock-offs  ');
  if r <> 'received' then raise exception 'FAIL 2: first report %', r; end if;
  r := public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'harassment');
  if r <> 'already' then raise exception 'FAIL 2: duplicate report %', r; end if;
  begin
    perform public.submit_report('stack', '4e900000-0000-4000-8000-000000000052', 'spam');
    raise exception 'FAIL 2: a private Stack could be reported';
  exception when no_data_found then null;
  end;
  begin
    perform public.submit_report('profile', '4e900000-0000-4000-8000-0000000000b1', 'spam');
    raise exception 'FAIL 2: own profile could be reported';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'made-up');
    raise exception 'FAIL 2: an unknown reason was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_report('comment', '4e900000-0000-4000-8000-000000000071', 'other', repeat('x', 501));
    raise exception 'FAIL 2: a 501-character explanation was accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000c1');
select public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'inappropriate');
reset role;
-- Real reports come in at different moments; in one test transaction they'd share now(), and the order of a tie
-- isn't fixed. C's report comes a second after B's, as it would in real life.
update private.reports set created_at = created_at + interval '1 second' where reporter_id = '4e900000-0000-4000-8000-0000000000c1';
do $$ begin
  if (select count(*) from private.report_cases where target_id = '4e900000-0000-4000-8000-000000000051') <> 1
     or (select count(*) from private.reports where target_id = '4e900000-0000-4000-8000-000000000051') <> 2
     or (select details from private.reports where reporter_id = '4e900000-0000-4000-8000-0000000000b1') <> 'Selling knock-offs' then
    raise exception 'FAIL 2: reports were not grouped into one case as expected';
  end if;
  insert into ids select 'case', id from private.report_cases where target_id = '4e900000-0000-4000-8000-000000000051';
end $$;

-- 3. Ordinary users (the reporter and the reported) can't read reports or act, whatever they try.
set local role authenticated;
do $$ declare u uuid; cid uuid := (select v from ids where k = 'case'); begin
  foreach u in array array['4e900000-0000-4000-8000-0000000000a1', '4e900000-0000-4000-8000-0000000000b1']::uuid[] loop
    perform pg_temp.as_user(u);
    if public.am_moderator() then raise exception 'FAIL 3: % is a reviewer', u; end if;
    if not pg_temp.denied('select public.mod_cases()')
       or not pg_temp.denied(format('select public.mod_case(%L)', cid))
       or not pg_temp.denied(format('select public.mod_set_status(%L, %L)', cid, 'dismissed'))
       or not pg_temp.denied(format('select public.mod_assign(%L, %L)', cid, u))
       or not pg_temp.denied(format('select public.mod_add_note(%L, %L)', cid, 'hi'))
       or not pg_temp.denied(format('select public.mod_set_hidden(%L, true, %L)', cid, 'because'))
       or not pg_temp.denied('select count(*) from private.reports')
       or not pg_temp.denied('select count(*) from private.report_cases')
       or not pg_temp.denied('select count(*) from private.moderators')
       or not pg_temp.denied($q$update private.report_cases set status = 'dismissed'$q$)
       or not pg_temp.denied($q$select private.add_moderator('repb')$q$) then
      raise exception 'FAIL 3: % reached the inbox or its actions', u;
    end if;
  end loop;
end $$;
reset role;
do $$ begin
  if (select status from private.report_cases where id = (select v from ids where k = 'case')) <> 'new' then
    raise exception 'FAIL 3: the case status changed';
  end if;
end $$;

-- 4. Reports alone never hide anything.
do $$ begin
  if (select hidden_at from public.stacks where id = '4e900000-0000-4000-8000-000000000051') is not null then
    raise exception 'FAIL 4: reports hid the Stack';
  end if;
end $$;

-- 5. Rate limit: 10 reports an hour; the 11th is refused with 'limited' and saved nowhere.
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000e1');
do $$ declare i int; r text; begin
  for i in 1..10 loop
    r := public.submit_report('stack', ('4e900000-0000-4000-8000-0000000006' || lpad(i::text, 2, '0'))::uuid, 'spam');
    if r <> 'received' then raise exception 'FAIL 5: report % was %', i, r; end if;
  end loop;
  r := public.submit_report('stack', '4e900000-0000-4000-8000-000000000611', 'spam');
  if r <> 'limited' then raise exception 'FAIL 5: the 11th report was %', r; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.reports where reporter_id = '4e900000-0000-4000-8000-0000000000e1') <> 10 then
    raise exception 'FAIL 5: a limited report was saved';
  end if;
end $$;

-- 6. The reviewer: the case with both reports and who sent them; status, assignment and a note, each logged.
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000f1');
do $$ declare cid uuid := (select v from ids where k = 'case'); c jsonb; begin
  if not public.am_moderator() then raise exception 'FAIL 6: M is not a reviewer'; end if;
  if not exists (select 1 from jsonb_array_elements(public.mod_cases()) x where (x ->> 'id')::uuid = cid and (x ->> 'report_count')::int = 2 and x ->> 'state' = 'live') then
    raise exception 'FAIL 6: the open list is missing the case: %', public.mod_cases();
  end if;
  perform public.mod_set_status(cid, 'in_review');
  perform public.mod_assign(cid, '4e900000-0000-4000-8000-0000000000f1');
  perform public.mod_add_note(cid, 'Looks like spam to me');
  begin
    perform public.mod_assign(cid, '4e900000-0000-4000-8000-0000000000b1');
    raise exception 'FAIL 6: assigned to someone who is not a reviewer';
  exception when invalid_parameter_value then null;
  end;
  c := public.mod_case(cid);
  if c ->> 'status' <> 'in_review' or c -> 'assignee' ->> 'handle' <> 'repm' or jsonb_array_length(c -> 'reports') <> 2
     or c -> 'reports' -> 0 -> 'reporter' ->> 'handle' <> 'repb' or c -> 'reports' -> 0 ->> 'reason' <> 'spam'
     or c -> 'notes' -> 0 ->> 'body' <> 'Looks like spam to me' or c -> 'now' -> 'meta' ->> 'path' is null
     or (select count(*) from jsonb_array_elements(c -> 'actions') a where a -> 'actor' ->> 'handle' = 'repm') <> 2 then
    raise exception 'FAIL 6: case detail %', c;
  end if;
  begin
    perform public.mod_set_hidden(cid, true, ' ');
    raise exception 'FAIL 6: hidden without a reason';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 7. Hide S1: gone for others (RLS, search, category, Explore, comments on it, likes), still there for A.
select public.mod_set_hidden((select v from ids where k = 'case'), true, 'Spam: links to a knock-off shop');
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
do $$ begin
  if pg_temp.s1_seen() <> '' then raise exception 'FAIL 7: B still sees the hidden Stack: %', pg_temp.s1_seen(); end if;
  if exists (select 1 from public.comments where stack_id = '4e900000-0000-4000-8000-000000000051') then
    raise exception 'FAIL 7: its comments are still readable';
  end if;
  begin
    insert into public.likes (user_id, stack_id) values ('4e900000-0000-4000-8000-0000000000b1', '4e900000-0000-4000-8000-000000000051');
    raise exception 'FAIL 7: a hidden Stack could be liked';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
select pg_temp.as_user(null);
do $$ begin
  if pg_temp.s1_seen() <> '' then raise exception 'FAIL 7: signed out still sees it: %', pg_temp.s1_seen(); end if;
end $$;
reset role;
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000a1');
do $$ begin
  if (select hidden_at from public.stacks where id = '4e900000-0000-4000-8000-000000000051') is null then
    raise exception 'FAIL 7: the owner can''t see their hidden Stack';
  end if;
end $$;
reset role;
do $$ begin
  if not exists (select 1 from private.moderation_actions where action = 'hide' and actor_id = '4e900000-0000-4000-8000-0000000000f1'
                   and reason = 'Spam: links to a knock-off shop' and target_id = '4e900000-0000-4000-8000-000000000051') then
    raise exception 'FAIL 7: the hide was not logged with who and why';
  end if;
end $$;

-- 8. Nobody but a reviewer changes hidden_at: an edit as A, a profile update, a direct comment insert.
update public.stacks set title = 'Zebra snacks!', hidden_at = null where id = '4e900000-0000-4000-8000-000000000051';
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000c1');
do $$ begin
  if not pg_temp.denied($q$update public.profiles set hidden_at = null where id = '4e900000-0000-4000-8000-0000000000c1'$q$) then
    raise exception 'FAIL 8: an owner could write their profile''s hidden_at';
  end if;
end $$;
update public.profiles set bio = 'hi' where id = '4e900000-0000-4000-8000-0000000000c1';
insert into public.comments (id, stack_id, body, hidden_at) values ('4e900000-0000-4000-8000-000000000072', '4e900000-0000-4000-8000-000000000601', 'x', now());
reset role;
do $$ begin
  if (select hidden_at from public.stacks where id = '4e900000-0000-4000-8000-000000000051') is null
     or (select hidden_at from public.profiles where id = '4e900000-0000-4000-8000-0000000000c1') is not null
     or (select bio from public.profiles where id = '4e900000-0000-4000-8000-0000000000c1') <> 'hi'
     or (select hidden_at from public.comments where id = '4e900000-0000-4000-8000-000000000072') is not null then
    raise exception 'FAIL 8: hidden_at changed outside the moderation actions';
  end if;
end $$;

-- 9. Edited since the report shows; restore brings it back for everyone; logged.
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000f1');
do $$ declare cid uuid := (select v from ids where k = 'case'); c jsonb; begin
  c := public.mod_case(cid);
  if c ->> 'state' <> 'hidden' or not (c -> 'reports' -> 0 ->> 'edited_since')::boolean or c -> 'reports' -> 0 -> 'snapshot' -> 'content' ->> 'title' <> 'Zebra snacks' then
    raise exception 'FAIL 9: edited since report not shown: %', c;
  end if;
  perform public.mod_set_hidden(cid, false, 'Seller confirmed legit');
  if public.mod_case(cid) ->> 'state' <> 'edited' then raise exception 'FAIL 9: state after restore %', public.mod_case(cid) ->> 'state'; end if;
  perform public.mod_set_status(cid, 'resolved');
end $$;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
do $$ begin
  if pg_temp.s1_seen() <> 'rls,search,category,explore' then raise exception 'FAIL 9: not back after restore: %', pg_temp.s1_seen(); end if;
end $$;

-- 10. A closed case: the same reporter within a day is 'already'; someone new reopens it.
do $$ begin
  if public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'spam') <> 'already' then
    raise exception 'FAIL 10: B reported again right after the case closed';
  end if;
end $$;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000e1');
reset role;
delete from private.reports where reporter_id = '4e900000-0000-4000-8000-0000000000e1'; -- make room under E's limit
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000e1');
select public.submit_report('stack', '4e900000-0000-4000-8000-000000000051', 'dangerous');
reset role;
do $$ begin
  if (select status from private.report_cases where id = (select v from ids where k = 'case')) <> 'new'
     or not exists (select 1 from private.moderation_actions where case_id = (select v from ids where k = 'case') and action = 'reopened') then
    raise exception 'FAIL 10: a new report did not reopen the closed case';
  end if;
end $$;

-- 11. A comment: B reports A's comment, M hides it; B no longer reads it (nor counts it), A still does.
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
select public.submit_report('comment', '4e900000-0000-4000-8000-000000000071', 'harassment', 'Insults me');
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000f1');
select public.mod_set_hidden((select (x ->> 'id')::uuid from jsonb_array_elements(public.mod_cases()) x where x ->> 'target_type' = 'comment'), true, 'Harassment');
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
do $$ begin
  if exists (select 1 from public.comments where id = '4e900000-0000-4000-8000-000000000071') then
    raise exception 'FAIL 11: B still reads the hidden comment';
  end if;
end $$;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000a1');
do $$ begin
  if not exists (select 1 from public.comments where id = '4e900000-0000-4000-8000-000000000071') then
    raise exception 'FAIL 11: its author lost their own comment';
  end if;
end $$;

-- 12. A profile: hidden means A's profile, Stacks and comments are gone for others (signed out too) and nobody can
--     follow A; A still has everything; nothing is deleted. Restore brings it all back.
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000c1');
select public.submit_report('profile', '4e900000-0000-4000-8000-0000000000a1', 'impersonation', 'Pretends to be a chef');
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000f1');
select public.mod_set_hidden((select (x ->> 'id')::uuid from jsonb_array_elements(public.mod_cases()) x where x ->> 'target_type' = 'profile'), true, 'Impersonation');
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
do $$ begin
  if exists (select 1 from public.profiles where id = '4e900000-0000-4000-8000-0000000000a1')
     or exists (select 1 from public.stacks where author_id = '4e900000-0000-4000-8000-0000000000a1')
     or pg_temp.s1_seen() <> '' then
    raise exception 'FAIL 12: B still sees the hidden account';
  end if;
  begin
    insert into public.follows (follower_id, followee_id) values ('4e900000-0000-4000-8000-0000000000b1', '4e900000-0000-4000-8000-0000000000a1');
    raise exception 'FAIL 12: B followed a hidden account';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
select pg_temp.as_user(null);
do $$ begin
  if exists (select 1 from public.profiles where id = '4e900000-0000-4000-8000-0000000000a1') or pg_temp.s1_seen() <> '' then
    raise exception 'FAIL 12: signed out still sees the hidden account';
  end if;
end $$;
reset role;
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000a1');
do $$ begin
  if not exists (select 1 from public.profiles where id = '4e900000-0000-4000-8000-0000000000a1' and hidden_at is not null)
     or (select count(*) from public.stacks where author_id = '4e900000-0000-4000-8000-0000000000a1') <> 13 then
    raise exception 'FAIL 12: the hidden account lost its own things';
  end if;
end $$;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000f1');
select public.mod_set_hidden((select (x ->> 'id')::uuid from jsonb_array_elements(public.mod_cases()) x where x ->> 'target_type' = 'profile'), false, 'Verified');
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
do $$ begin
  if not exists (select 1 from public.profiles where id = '4e900000-0000-4000-8000-0000000000a1') then
    raise exception 'FAIL 12: the account is not back after restore';
  end if;
end $$;

-- 13. Deleted since the report shows as deleted; hiding it then says so.
reset role;
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000b1');
select public.submit_report('stack', '4e900000-0000-4000-8000-000000000602', 'spam');
reset role;
delete from public.stacks where id = '4e900000-0000-4000-8000-000000000602';
set local role authenticated;
select pg_temp.as_user('4e900000-0000-4000-8000-0000000000f1');
do $$ declare c jsonb; begin
  select x into c from jsonb_array_elements(public.mod_cases()) x where (x ->> 'target_id')::uuid = '4e900000-0000-4000-8000-000000000602';
  if c ->> 'state' <> 'deleted' or c -> 'summary' ->> 'title' <> 'Rate 2' then raise exception 'FAIL 13: deleted case %', c; end if;
  begin
    perform public.mod_set_hidden((c ->> 'id')::uuid, true, 'too late');
    raise exception 'FAIL 13: hid something deleted';
  exception when no_data_found then null;
  end;
end $$;
reset role;

select 'reports_moderation: all checks passed';
rollback;
