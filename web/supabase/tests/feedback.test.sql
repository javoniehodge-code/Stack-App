-- Regression tests for 20270120000000_feedback.sql (Give feedback and its admin inbox). Run only on a disposable test
-- database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/feedback.test.sql
--
-- U sends feedback; M is a reviewer.

begin;

insert into auth.users (id, email) values
  ('fb000000-0000-4000-8000-0000000000a1', 'fb.u@stack.test'),
  ('fb000000-0000-4000-8000-0000000000f1', 'fb.m@stack.test');
insert into public.profiles (id, handle, name) values
  ('fb000000-0000-4000-8000-0000000000a1', 'fbu', 'Fb U'),
  ('fb000000-0000-4000-8000-0000000000f1', 'fbm', 'Fb M')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;
select private.add_moderator('fbm', 'test reviewer');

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
create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then return true;
end $$;
grant execute on function pg_temp.refused(text) to authenticated, anon;

-- 1. Signed out: can't send feedback, read it or manage it.
set local role anon;
select pg_temp.as_user(null);
do $$ begin
  if not pg_temp.denied($q$select public.submit_feedback('idea', 'hello', false)$q$) then raise exception 'FAIL 1: signed out could send'; end if;
  if not pg_temp.denied('select public.mod_feedback()') or not pg_temp.denied('select count(*) from private.feedback') then
    raise exception 'FAIL 1: signed out reached the feedback';
  end if;
end $$;

-- 2. U sends: a choice and a message are required; unchecked keeps no email, checked shows the account's.
set local role authenticated;
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000a1');
do $$ declare r text; begin
  if not pg_temp.refused($q$select public.submit_feedback('rating', 'hi', false)$q$) then raise exception 'FAIL 2: unknown choice accepted'; end if;
  if not pg_temp.refused($q$select public.submit_feedback('idea', '   ', false)$q$) then raise exception 'FAIL 2: blank message accepted'; end if;
  if not pg_temp.refused($q$select public.submit_feedback('idea', repeat('x', 2001), false)$q$) then raise exception 'FAIL 2: 2001 characters accepted'; end if;
  r := public.submit_feedback('stuck', '  I got lost  ', false);
  if r <> 'received' then raise exception 'FAIL 2: first send %', r; end if;
  r := public.submit_feedback('worked', 'Reply please', true);
  if r <> 'received' then raise exception 'FAIL 2: second send %', r; end if;
end $$;

-- 3. A regular account can't read or manage feedback, its own included.
do $$ begin
  if not pg_temp.denied('select public.mod_feedback()') or not pg_temp.denied('select count(*) from private.feedback') then
    raise exception 'FAIL 3: a regular account read feedback';
  end if;
  if not pg_temp.denied($q$select public.mod_feedback_set((select gen_random_uuid()), 'reviewed')$q$) then
    raise exception 'FAIL 3: a regular account managed feedback';
  end if;
end $$;

-- 4. The reviewer sees who sent each, the email only with permission, and can mark Reviewed and tag.
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000f1');
do $$ declare list jsonb; a jsonb; b jsonb; begin
  list := public.mod_feedback('new');
  select x into a from jsonb_array_elements(list) x where x->>'message' = 'I got lost';
  select x into b from jsonb_array_elements(list) x where x->>'message' = 'Reply please';
  if a is null or b is null then raise exception 'FAIL 4: missing feedback (message not trimmed?) %', list; end if;
  if a->'author'->>'handle' <> 'fbu' or b->'author'->>'handle' <> 'fbu' then raise exception 'FAIL 4: sender not shown'; end if;
  if (a->>'contact')::boolean or a->>'email' is not null then raise exception 'FAIL 4: unchecked feedback has an email %', a; end if;
  if not (b->>'contact')::boolean or b->>'email' <> 'fb.u@stack.test' then raise exception 'FAIL 4: checked feedback lacks the email %', b; end if;
  if a->>'status' <> 'new' then raise exception 'FAIL 4: not New at first'; end if;
  perform public.mod_feedback_set((a->>'id')::uuid, 'reviewed', 'create');
  if not pg_temp.refused(format($q$select public.mod_feedback_set(%L, 'reviewed', 'browse')$q$, a->>'id')) then raise exception 'FAIL 4: unknown tag accepted'; end if;
  if exists (select 1 from jsonb_array_elements(public.mod_feedback('new')) x where x->>'id' = a->>'id') then raise exception 'FAIL 4: still New'; end if;
  select x into a from jsonb_array_elements(public.mod_feedback('reviewed')) x where x->>'id' = a->>'id';
  if a->>'tag' <> 'create' then raise exception 'FAIL 4: tag not saved'; end if;
end $$;

-- 5. Rate limit: 10 an hour per account (2 sent above), and a limited send saves nothing.
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000a1');
do $$ declare r text; begin
  for i in 3..10 loop
    r := public.submit_feedback('idea', 'n' || i, false);
    if r <> 'received' then raise exception 'FAIL 5: send % was %', i, r; end if;
  end loop;
  r := public.submit_feedback('idea', 'n11', false);
  if r <> 'limited' then raise exception 'FAIL 5: the 11th send was %', r; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from private.feedback where message = 'n11') then raise exception 'FAIL 5: a limited send was saved'; end if;
end $$;

select 'feedback: all checks passed';
rollback;
