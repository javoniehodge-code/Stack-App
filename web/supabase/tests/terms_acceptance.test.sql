-- Regression tests for 20270119000000_terms_acceptance.sql. Run against a scratch database built from the migrations
-- (see docs/party-mode-audit/schema-compare/build-clean.sh), never against a shared database:
--   psql "host=/tmp port=55432 dbname=<scratch db>" -v ON_ERROR_STOP=1 -f web/supabase/tests/terms_acceptance.test.sql
-- Each check raises an exception when it fails. Everything runs in one transaction that is rolled back.

begin;

insert into auth.users (id, email, encrypted_password) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'existing@test.invalid', 'x'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', 'new@test.invalid', 'x');
-- An account from before the Terms: it has a profile and no record, and is never asked.
insert into public.profiles (id, handle, name) values ('aaaaaaaa-0000-4000-8000-00000000000a', 'existing.user', 'Existing User');

-- 1. The old 2-argument create_profile is gone, so nothing makes a profile without the Terms version.
do $$ begin
  if to_regprocedure('public.create_profile(text,text)') is not null then
    raise exception 'FAIL 1: the 2-argument create_profile still exists';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-00000000000b', true);

-- 2. No version, or an out-of-date one, is refused with hint 'terms' and makes no profile.
do $$
declare v text;
begin
  foreach v in array array[null, '', 'beta-0'] loop
    begin
      perform public.create_profile('New Person', 'new.person', v);
      raise exception 'FAIL 2: create_profile accepted Terms version %', coalesce(v, 'null');
    exception when sqlstate '22023' then
      if sqlerrm not like '%Terms%' then raise; end if;
    end;
  end loop;
  if exists (select 1 from public.profiles where handle = 'new.person') then
    raise exception 'FAIL 2: a refused create_profile left a profile';
  end if;
end $$;

-- 3. The record is private: signed-in users can't read or write it.
do $$ begin
  begin
    perform 1 from private.terms_acceptances;
    raise exception 'FAIL 3: authenticated can read private.terms_acceptances';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into private.terms_acceptances (user_id, version) values ('bbbbbbbb-0000-4000-8000-00000000000b', '2026-12-beta-1');
    raise exception 'FAIL 3: authenticated can write private.terms_acceptances';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Agreeing to the current version makes the profile and records the version and time. A retry changes nothing.
do $$
declare p public.profiles;
begin
  p := public.create_profile('New Person', 'new.person', '2026-12-beta-1');
  if p.handle <> 'new.person' then raise exception 'FAIL 4: wrong profile %', p.handle; end if;
  p := public.create_profile('New Person', 'new.person', '2026-12-beta-1');
end $$;

-- 5. Existing account: create_profile returns its profile unchanged and records nothing for it.
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-00000000000a', true);
do $$
declare p public.profiles;
begin
  p := public.create_profile('Other', 'other.name', null);
  if p.handle <> 'existing.user' then raise exception 'FAIL 5: existing profile changed to %', p.handle; end if;
end $$;

reset role;

do $$
declare n int; t timestamptz;
begin
  select count(*), max(accepted_at) into n, t from private.terms_acceptances where user_id = 'bbbbbbbb-0000-4000-8000-00000000000b' and version = '2026-12-beta-1';
  if n <> 1 or t is null then raise exception 'FAIL 4: expected one record with a time, got % (%)', n, t; end if;
  if exists (select 1 from private.terms_acceptances where user_id = 'aaaaaaaa-0000-4000-8000-00000000000a') then
    raise exception 'FAIL 5: an existing account was recorded as having agreed';
  end if;
end $$;

-- 6. Erasing an account removes its record with it.
delete from auth.users where id = 'bbbbbbbb-0000-4000-8000-00000000000b';
do $$ begin
  if exists (select 1 from private.terms_acceptances where user_id = 'bbbbbbbb-0000-4000-8000-00000000000b') then
    raise exception 'FAIL 6: the record outlived the account';
  end if;
end $$;

select 'terms_acceptance: all checks passed' as result;
rollback;
