-- Regression tests for 20261216000000_profile_photo_replace.sql (Task 9c, PH-12 to PH-14 in the database). Run only on
-- a disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled
-- back. The app's side is in e2e/profile-photo.e2e.mjs.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_photo_replace.test.sql

begin;

insert into auth.users (id, email) values
  ('fb0fb0fb-0000-4000-8000-0000000000a1', 'replace.a@stack.test'),
  ('fb0fb0fb-0000-4000-8000-0000000000b1', 'replace.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('fb0fb0fb-0000-4000-8000-0000000000a1', 'replacea', 'Replace A'),
  ('fb0fb0fb-0000-4000-8000-0000000000b1', 'replaceb', 'Replace B')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;

set local role authenticated;
select pg_temp.as_user('fb0fb0fb-0000-4000-8000-0000000000a1');
do $$
declare
  p0 text := 'fb0fb0fb-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-000000000000.jpg';
  p1 text := 'fb0fb0fb-0000-4000-8000-0000000000a1/11111111-1111-4111-8111-111111111111.jpg';
  p2 text := 'fb0fb0fb-0000-4000-8000-0000000000a1/22222222-2222-4222-8222-222222222222.jpg';
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  got record;
begin
  -- The first photo replaces nothing.
  select * into got from public.set_profile_photo(gen_random_uuid(), p0);
  if got.replaced is not null or got.current_photo <> p0 then raise exception 'PH-13 failed: the first photo reported %', row_to_json(got); end if;

  -- PH-13. Two tabs both opened Edit profile on p0. Tab 1 saves p1: it replaced p0. Tab 2 saves p2: it replaced p1
  -- (not the p0 it started with), so tab 2 deletes p1 and only p2 is left.
  select * into got from public.set_profile_photo(r1, p1);
  if got.replaced is distinct from p0 then raise exception 'PH-13 failed: tab 1 replaced %', got.replaced; end if;
  select * into got from public.set_profile_photo(r2, p2);
  if got.replaced is distinct from p1 then raise exception 'PH-13 failed: tab 2 replaced % (should be tab 1''s)', got.replaced; end if;

  -- PH-12. Tab 1's answer was lost; asking again with its id changes nothing and says what it replaced.
  select * into got from public.set_profile_photo(r1, p1);
  if got.replaced is distinct from p0 or got.current_photo <> p2 then raise exception 'PH-12 failed: asking again answered %', row_to_json(got); end if;
  if (select photo from public.profiles where id = 'fb0fb0fb-0000-4000-8000-0000000000a1') <> p2 then
    raise exception 'PH-12 failed: asking again changed the photo';
  end if;

  -- PH-14. Settling a save that went through: applied, and what it replaced.
  select * into got from public.settle_photo_save(r2);
  if not got.applied or got.replaced is distinct from p1 then raise exception 'PH-14 failed: settling a saved request answered %', row_to_json(got); end if;
  -- Settling one that never arrived closes it: not applied; when it arrives late it changes nothing.
  declare r3 uuid := gen_random_uuid(); p3 text := 'fb0fb0fb-0000-4000-8000-0000000000a1/33333333-3333-4333-8333-333333333333.jpg';
  begin
    select * into got from public.settle_photo_save(r3);
    if got.applied or got.replaced is not null then raise exception 'PH-14 failed: settling an unknown request answered %', row_to_json(got); end if;
    select * into got from public.set_profile_photo(r3, p3);
    if got.applied or got.replaced is not null or got.current_photo <> p2 then raise exception 'PH-14 failed: a closed request applied: %', row_to_json(got); end if;
    if (select photo from public.profiles where id = 'fb0fb0fb-0000-4000-8000-0000000000a1') <> p2 then raise exception 'PH-14 failed: a closed request changed the photo'; end if;
    select * into got from public.settle_photo_save(r3);
    if got.applied then raise exception 'PH-14 failed: settling twice changed the answer'; end if;
  end;

  -- Removing: replaces p2, leaves none.
  select * into got from public.set_profile_photo(gen_random_uuid(), null);
  if got.replaced is distinct from p2 or got.current_photo is not null then raise exception 'PH-4 failed: removing answered %', row_to_json(got); end if;
end $$;

-- Someone else's request id is refused; the records aren't readable directly.
select pg_temp.as_user('fb0fb0fb-0000-4000-8000-0000000000b1');
do $$
declare r uuid;
begin
  reset role;
  select id into r from public.photo_saves where owner_id = 'fb0fb0fb-0000-4000-8000-0000000000a1' limit 1;
  set local role authenticated;
  begin
    perform public.set_profile_photo(r, null);
    raise exception 'PH-12 failed: B answered from A''s record';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.settle_photo_save(r);
    raise exception 'PH-14 failed: B settled A''s request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from public.photo_saves;
    raise exception 'PH-12 failed: the save records are readable';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

rollback;
\echo 'profile_photo_replace: all checks passed'
