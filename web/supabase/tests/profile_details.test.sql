-- Regression tests for 20270106000000_profile_details.sql (profile details pack: profession and location). Run only on
-- a disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_details.test.sql

begin;

insert into auth.users (id, email) values
  ('d7d7d7d7-0000-4000-8000-0000000000a1', 'details.a@stack.test'),
  ('d7d7d7d7-0000-4000-8000-0000000000b1', 'details.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('d7d7d7d7-0000-4000-8000-0000000000a1', 'detailsa', 'Details A'),
  ('d7d7d7d7-0000-4000-8000-0000000000b1', 'detailsb', 'Details B');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;

-- 1. New and existing profiles start with neither.
do $$ begin
  if exists (select 1 from public.profiles where id = 'd7d7d7d7-0000-4000-8000-0000000000a1' and (profession is not null or location_name is not null)) then
    raise exception 'PD-1: profession and location should start empty';
  end if;
end $$;

-- 2. The owner sets both.
set local role authenticated;
select pg_temp.as_user('d7d7d7d7-0000-4000-8000-0000000000a1');
update public.profiles set profession = 'Food writer', location_name = 'Mexico City, Mexico' where id = 'd7d7d7d7-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if not exists (select 1 from public.profiles where id = 'd7d7d7d7-0000-4000-8000-0000000000a1' and profession = 'Food writer' and location_name = 'Mexico City, Mexico') then
    raise exception 'PD-2: the owner should be able to set profession and location';
  end if;
end $$;

-- 3. Someone else can't change them, and a signed-out request can read them.
set local role authenticated;
select pg_temp.as_user('d7d7d7d7-0000-4000-8000-0000000000b1');
update public.profiles set profession = 'Hacked', location_name = 'Nowhere' where id = 'd7d7d7d7-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if not exists (select 1 from public.profiles where id = 'd7d7d7d7-0000-4000-8000-0000000000a1' and profession = 'Food writer' and location_name = 'Mexico City, Mexico') then
    raise exception 'PD-3: another account changed the profile details';
  end if;
end $$;
set local role anon;
do $$ begin
  if (select profession || ' / ' || location_name from public.profiles where handle = 'detailsa') is distinct from 'Food writer / Mexico City, Mexico' then
    raise exception 'PD-3b: signed-out readers should see profession and location';
  end if;
end $$;
reset role;

-- 4. Empty, untrimmed and too long values are refused; null clears.
do $$
declare v text;
begin
  foreach v in array array['', ' Chef', 'Chef ', repeat('x', 41)] loop
    begin
      update public.profiles set profession = v where id = 'd7d7d7d7-0000-4000-8000-0000000000a1';
      raise exception 'PD-4: profession % should be refused', quote_literal(v);
    exception when check_violation then null;
    end;
  end loop;
  foreach v in array array['', ' Lima', 'Lima ', repeat('x', 61)] loop
    begin
      update public.profiles set location_name = v where id = 'd7d7d7d7-0000-4000-8000-0000000000a1';
      raise exception 'PD-4: location % should be refused', quote_literal(v);
    exception when check_violation then null;
    end;
  end loop;
end $$;
update public.profiles set profession = repeat('é', 40), location_name = repeat('ü', 60) where id = 'd7d7d7d7-0000-4000-8000-0000000000a1';
set local role authenticated;
select pg_temp.as_user('d7d7d7d7-0000-4000-8000-0000000000a1');
update public.profiles set profession = null, location_name = null where id = 'd7d7d7d7-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if exists (select 1 from public.profiles where id = 'd7d7d7d7-0000-4000-8000-0000000000a1' and (profession is not null or location_name is not null)) then
    raise exception 'PD-4b: the owner should be able to clear both';
  end if;
end $$;

select 'profile_details: all checks passed' as result;
rollback;
