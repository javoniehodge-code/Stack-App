-- Regression tests for 20270124000000_profile_rules.sql (profile names up to 40; dev and icon.svg reserved). Run only
-- on a disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled
-- back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_rules.test.sql

begin;

insert into auth.users (id, email) values
  ('e4e4e4e4-0000-4000-8000-0000000000a1', 'rules.a@stack.test'),
  ('e4e4e4e4-0000-4000-8000-0000000000b1', 'rules.b@stack.test'),
  ('e4e4e4e4-0000-4000-8000-0000000000c1', 'rules.c@stack.test');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;
-- private.terms_current() isn't callable by authenticated: read it as postgres for the signups below.
select set_config('test.terms', private.terms_current(), true);

-- 1. Signup: 41 characters is refused with the "name" hint, 40 is fine.
set local role authenticated;
select pg_temp.as_user('e4e4e4e4-0000-4000-8000-0000000000a1');
do $$
declare hint text;
begin
  begin
    perform public.create_profile(repeat('n', 41), 'rulesa', current_setting('test.terms'));
    raise exception 'PR-1: a 41-character name was accepted at signup';
  exception when sqlstate '22023' then
    get stacked diagnostics hint = pg_exception_hint;
    if hint is distinct from 'name' then raise exception 'PR-1: wrong hint %', hint; end if;
  end;
end $$;
select public.create_profile(repeat('n', 40), 'rulesa', current_setting('test.terms'));
reset role;
do $$ begin
  if not exists (select 1 from public.profiles where id = 'e4e4e4e4-0000-4000-8000-0000000000a1' and char_length(name) = 40) then
    raise exception 'PR-1b: a 40-character name should be accepted at signup';
  end if;
end $$;

-- 2. Edit profile: 41 is refused, 40 is fine.
set local role authenticated;
select pg_temp.as_user('e4e4e4e4-0000-4000-8000-0000000000a1');
do $$ begin
  begin
    update public.profiles set name = repeat('m', 41) where id = 'e4e4e4e4-0000-4000-8000-0000000000a1';
    raise exception 'PR-2: a 41-character name was saved';
  exception when check_violation then null;
  end;
end $$;
update public.profiles set name = repeat('m', 40) where id = 'e4e4e4e4-0000-4000-8000-0000000000a1';
reset role;

-- 3. dev and icon.svg are reserved, at signup and as a new username, in any letter case.
do $$ begin
  if not (public.handle_is_reserved('dev') and public.handle_is_reserved('DEV') and public.handle_is_reserved('icon.svg')) then
    raise exception 'PR-3: dev and icon.svg should be reserved';
  end if;
  if public.handle_is_reserved('devs') or public.handle_is_reserved('icon') then
    raise exception 'PR-3: only the exact names are reserved';
  end if;
end $$;
set local role authenticated;
select pg_temp.as_user('e4e4e4e4-0000-4000-8000-0000000000b1');
do $$
declare hint text;
begin
  begin
    perform public.create_profile('Dev', 'dev', current_setting('test.terms'));
    raise exception 'PR-3b: @dev was accepted at signup';
  exception when sqlstate '22023' then
    get stacked diagnostics hint = pg_exception_hint;
    if hint is distinct from 'handle_reserved' then raise exception 'PR-3b: wrong hint %', hint; end if;
  end;
end $$;
select pg_temp.as_user('e4e4e4e4-0000-4000-8000-0000000000a1');
do $$ begin
  begin
    update public.profiles set handle = 'icon.svg' where id = 'e4e4e4e4-0000-4000-8000-0000000000a1';
    raise exception 'PR-3c: @icon.svg was saved as a new username';
  exception when check_violation then null;
  end;
end $$;
reset role;

rollback;
\echo profile_rules: all passed
