-- Regression tests for 20261209000000_profile_links.sql (Profile v2, P3b: L-5). Run only on a disposable test database
-- that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_links.test.sql

begin;

insert into auth.users (id, email) values
  ('b8b8b8b8-0000-4000-8000-0000000000a1', 'links.a@stack.test'),
  ('b8b8b8b8-0000-4000-8000-0000000000b1', 'links.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('b8b8b8b8-0000-4000-8000-0000000000a1', 'linksa', 'Links A'),
  ('b8b8b8b8-0000-4000-8000-0000000000b1', 'linksb', 'Links B');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;

-- 0. Every profile starts with no links.
do $$ begin
  if exists (select 1 from public.profiles where links <> '[]'::jsonb) then raise exception 'L-5: links should default to []'; end if;
end $$;

-- 1. Valid lists pass; each bad one is refused by the check.
do $$
declare
  bad jsonb;
  six jsonb := '[{"kind":"newsletter","url":"https://a.co"},{"kind":"bookings","url":"https://b.co"},{"kind":"website","url":"http://c.co/x?y=1"},{"kind":"shop","url":"https://d.co"},{"kind":"portfolio","url":"https://e.co"},{"kind":"podcast","url":"https://f.co"}]';
begin
  update public.profiles set links = six where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
  update public.profiles set links = '[]' where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
  foreach bad in array array[
    six || '[{"kind":"website","url":"https://g.co"}]'::jsonb,                          -- a seventh (and repeated) link
    '[{"kind":"shop","url":"https://a.co"},{"kind":"shop","url":"https://b.co"}]',       -- a repeated kind
    '[{"kind":"etsy","url":"https://a.co"}]',                                              -- an unknown kind
    '[{"kind":"website","url":"javascript:alert(1)"}]',                                   -- not http(s)
    '[{"kind":"website","url":"https://a.co/my page"}]',                                  -- a space
    jsonb_build_array(jsonb_build_object('kind', 'website', 'url', 'https://a.co/' || repeat('x', 2048))), -- too long
    '[{"kind":"website","url":"https://a.co","extra":1}]',                                -- another field
    '[{"kind":"website"}]',                                                               -- no URL
    '["https://a.co"]',                                                                   -- not an object
    '{"kind":"website","url":"https://a.co"}'                                             -- not a list
  ]::jsonb[] loop
    begin
      update public.profiles set links = bad where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
      raise exception 'L-5 failed: accepted %', bad;
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- 2. Only the owner can change their links.
set local role authenticated;
select pg_temp.as_user('b8b8b8b8-0000-4000-8000-0000000000b1');
update public.profiles set links = '[{"kind":"website","url":"https://evil.co"}]' where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if (select links from public.profiles where id = 'b8b8b8b8-0000-4000-8000-0000000000a1') <> '[]'::jsonb then
    raise exception 'L-5 failed: another account changed A''s links';
  end if;
end $$;
set local role anon;
do $$ begin
  update public.profiles set links = '[{"kind":"website","url":"https://evil.co"}]' where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
  raise exception 'L-5 failed: a signed-out request could update links';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role authenticated;
select pg_temp.as_user('b8b8b8b8-0000-4000-8000-0000000000a1');
update public.profiles set links = '[{"kind":"podcast","url":"https://pod.co"},{"kind":"website","url":"https://me.co"}]',
  featured_link_label = null, featured_link_url = null where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if (select links -> 0 ->> 'kind' from public.profiles where id = 'b8b8b8b8-0000-4000-8000-0000000000a1') is distinct from 'podcast' then
    raise exception 'L-5 failed: the owner could not save their links in order';
  end if;
end $$;

select 'profile_links ok: L-5 (check refuses 10 bad lists; only the owner can change links; order kept)' as result;

rollback;
