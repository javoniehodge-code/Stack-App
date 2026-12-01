-- Regression tests for 20261209000000_profile_links.sql (Profile v2, P3b: EL-10). Run only on a disposable test
-- database that has it applied (never on live). Everything runs in one transaction and is rolled back.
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

-- 1. Valid lists pass; each bad one is refused by the check.
do $$
declare
  bad jsonb;
  six jsonb := '[{"type":"newsletter","heading":"The Sunday Stack","url":"you.substack.com"},{"type":"bookings","heading":"Bookings","url":"calendly.com/you"},{"type":"website","heading":"Website","url":"https://you.com/a?b=1"},{"type":"shop","heading":"Shop","url":"etsy.com/shop/you"},{"type":"podcast","heading":"Podcast","url":"open.spotify.com/show/x"},{"type":"portfolio","heading":"Portfolio","url":"http://behance.net/you"}]';
begin
  update public.profiles set links = six where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
  update public.profiles set links = '[]' where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
  foreach bad in array array[
    six || '[{"type":"website","heading":"Again","url":"g.co"}]'::jsonb,                                  -- a seventh (and repeated) link
    '[{"type":"shop","heading":"A","url":"a.co"},{"type":"shop","heading":"B","url":"b.co"}]',            -- a repeated type
    '[{"type":"etsy","heading":"Etsy","url":"etsy.com"}]',                                                  -- an unknown type
    '[{"type":"website","heading":"W","url":"javascript:alert(1)"}]',                                     -- another scheme
    '[{"type":"website","heading":"W","url":"javascript:a.b//x"}]',                                       -- another scheme, dotted
    '[{"type":"website","heading":"W","url":"you.com/my page"}]',                                         -- a space
    '[{"type":"website","heading":"W","url":"localhost"}]',                                               -- no dotted host
    jsonb_build_array(jsonb_build_object('type', 'website', 'heading', 'W', 'url', 'a.co/' || repeat('x', 2048))), -- too long
    jsonb_build_array(jsonb_build_object('type', 'website', 'heading', repeat('h', 41), 'url', 'a.co')),         -- heading too long
    '[{"type":"website","heading":"  ","url":"a.co"}]',                                                    -- empty heading
    '[{"type":"website","heading":"W","url":"a.co","extra":1}]',                                          -- another field
    '[{"type":"website","url":"a.co"}]',                                                                    -- no heading
    '[{"type":"website","heading":"W","url":7}]',                                                          -- url not text
    '["a.co"]',                                                                                             -- not an object
    '{"type":"website","heading":"W","url":"a.co"}'                                                         -- not a list
  ]::jsonb[] loop
    begin
      update public.profiles set links = bad where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
      raise exception 'EL-10 failed: accepted %', bad;
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- 2. Only the owner can change their links.
set local role authenticated;
select pg_temp.as_user('b8b8b8b8-0000-4000-8000-0000000000b1');
update public.profiles set links = '[{"type":"website","heading":"W","url":"evil.co"}]' where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if (select links from public.profiles where id = 'b8b8b8b8-0000-4000-8000-0000000000a1') <> '[]'::jsonb then
    raise exception 'EL-10 failed: another account changed A''s links';
  end if;
end $$;
set local role anon;
do $$ begin
  update public.profiles set links = '[{"type":"website","heading":"W","url":"evil.co"}]' where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
  raise exception 'EL-10 failed: a signed-out request could update links';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role authenticated;
select pg_temp.as_user('b8b8b8b8-0000-4000-8000-0000000000a1');
update public.profiles set links = '[{"type":"podcast","heading":"My show","url":"pod.co"},{"type":"website","heading":"Website","url":"me.co"}]'
 where id = 'b8b8b8b8-0000-4000-8000-0000000000a1';
reset role;
do $$ begin
  if (select links -> 0 ->> 'heading' from public.profiles where id = 'b8b8b8b8-0000-4000-8000-0000000000a1') is distinct from 'My show' then
    raise exception 'EL-10 failed: the owner could not save their links in order';
  end if;
end $$;

select 'profile_links ok: EL-10 (check refuses 15 bad lists; only the owner can change links; order kept)' as result;

rollback;
