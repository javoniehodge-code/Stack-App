-- Regression tests for 20261211000000_bulk_delete.sql (Profile v2, P7: SEL-6). Run only on a disposable test database
-- that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/bulk_delete.test.sql

begin;

insert into auth.users (id, email) values
  ('f5f5f5f5-0000-4000-8000-0000000000a1', 'bulk.a@stack.test'),
  ('f5f5f5f5-0000-4000-8000-0000000000b1', 'bulk.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('f5f5f5f5-0000-4000-8000-0000000000a1', 'bulka', 'Bulk A'),
  ('f5f5f5f5-0000-4000-8000-0000000000b1', 'bulkb', 'Bulk B')
on conflict (id) do nothing;

-- A: a1–a5 Public, ap Private, au Invite Only; B: b1 Public. A's drafts d1, d2, and de (an edit draft of a5).
create function pg_temp.add(id uuid, author uuid, vis text) returns void language sql as $$
  insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
  values (id, author, 'Bulk ' || right(id::text, 3),
          jsonb_build_array(jsonb_build_object('label', null, 'lines', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'text', 'One', 'link', null, 'format', 'num')))),
          'published', vis, 1) $$;
select pg_temp.add(('f5f5f5f5-0000-4000-8000-0000000001a' || n)::uuid, 'f5f5f5f5-0000-4000-8000-0000000000a1', 'public') from generate_series(1, 5) n;
select pg_temp.add('f5f5f5f5-0000-4000-8000-0000000002a1', 'f5f5f5f5-0000-4000-8000-0000000000a1', 'private');
select pg_temp.add('f5f5f5f5-0000-4000-8000-0000000003a1', 'f5f5f5f5-0000-4000-8000-0000000000a1', 'unlisted');
select pg_temp.add('f5f5f5f5-0000-4000-8000-0000000001b1', 'f5f5f5f5-0000-4000-8000-0000000000b1', 'public');
insert into public.drafts (id, owner_id, content, step) values
  ('f5f5f5f5-0000-4000-8000-0000000004d1', 'f5f5f5f5-0000-4000-8000-0000000000a1', '{"v":1,"title":"D1","sections":[]}', 'build'),
  ('f5f5f5f5-0000-4000-8000-0000000004d2', 'f5f5f5f5-0000-4000-8000-0000000000a1', '{"v":1,"title":"D2","sections":[]}', 'build');
insert into public.drafts (id, owner_id, content, step, edit_of) values
  ('f5f5f5f5-0000-4000-8000-0000000004de', 'f5f5f5f5-0000-4000-8000-0000000000a1', '{"v":1,"title":"Edit","sections":[]}', 'build', 'f5f5f5f5-0000-4000-8000-0000000001a5');
insert into public.profile_pins (owner_id, stack_id, position) values
  ('f5f5f5f5-0000-4000-8000-0000000000a1', 'f5f5f5f5-0000-4000-8000-0000000001a1', 1),
  ('f5f5f5f5-0000-4000-8000-0000000000a1', 'f5f5f5f5-0000-4000-8000-0000000001a2', 2);

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated;
-- Runs `q` as `uid`; returns 'ok:<result>' or the error code.
create function pg_temp.try(uid uuid, q text) returns text language plpgsql as $$
declare code text; res text;
begin
  perform pg_temp.as_user(uid);
  set local role authenticated;
  begin
    execute q into res;
    reset role;
    return 'ok:' || coalesce(res, '');
  exception when others then
    get stacked diagnostics code = returned_sqlstate;
    reset role;
    return code;
  end;
end $$;
create function pg_temp.left_() returns text language sql as $$
  select (select string_agg(right(id::text, 3), ',' order by id) from public.stacks where author_id = 'f5f5f5f5-0000-4000-8000-0000000000a1') || ' | ' ||
         (select string_agg(right(id::text, 3), ',' order by id) from public.drafts where owner_id = 'f5f5f5f5-0000-4000-8000-0000000000a1') $$;

do $$
declare
  a uuid := 'f5f5f5f5-0000-4000-8000-0000000000a1';
  b uuid := 'f5f5f5f5-0000-4000-8000-0000000000b1';
  before text := pg_temp.left_();
  r text;
  q text;
  req uuid := 'f5f5f5f5-0000-4000-8000-00000000aaa1';
begin
  assert before = '1a1,1a2,1a3,1a4,1a5,2a1,3a1 | 4d1,4d2,4de', 'setup: ' || before;

  -- Bad sets refuse the whole call, nothing deleted.
  foreach q in array array[
    'select public.delete_stacks(array[]::uuid[], ''public'', gen_random_uuid())',                                                                -- empty
    'select public.delete_stacks(null, ''public'', gen_random_uuid())',                                                                          -- null
    'select public.delete_stacks(array(select gen_random_uuid() from generate_series(1, 501)), ''public'', gen_random_uuid())',                    -- over 500
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'',''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], ''public'', gen_random_uuid())', -- repeated
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], ''everything'', gen_random_uuid())',                    -- unknown list
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], ''public'', null)',                                    -- no request id
    'select public.delete_drafts(array[]::uuid[], gen_random_uuid())'
  ] loop
    r := pg_temp.try(a, q);
    assert r = '22023', 'bad set accepted (' || r || '): ' || q;
  end loop;
  foreach q in array array[
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'',''f5f5f5f5-0000-4000-8000-0000000009a9'']::uuid[], ''public'', gen_random_uuid())', -- unknown id
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'',''f5f5f5f5-0000-4000-8000-0000000001b1'']::uuid[], ''public'', gen_random_uuid())', -- B's
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'',''f5f5f5f5-0000-4000-8000-0000000004d1'']::uuid[], ''public'', gen_random_uuid())', -- a draft id
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'',''f5f5f5f5-0000-4000-8000-0000000002a1'']::uuid[], ''public'', gen_random_uuid())', -- Private in the Public list
    'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000002a1'',''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], ''hidden'', gen_random_uuid())', -- Public in the hidden list
    'select public.delete_drafts(array[''f5f5f5f5-0000-4000-8000-0000000004d1'',''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], gen_random_uuid())'             -- a Stack id as a draft
  ] loop
    r := pg_temp.try(a, q);
    assert r = 'P0002', 'mixed set accepted (' || r || '): ' || q;
  end loop;
  -- B can't delete A's.
  r := pg_temp.try(b, 'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], ''public'', gen_random_uuid())');
  assert r = 'P0002', 'B deleted A''s Stack: ' || r;
  r := pg_temp.try(b, 'select public.delete_drafts(array[''f5f5f5f5-0000-4000-8000-0000000004d1'']::uuid[], gen_random_uuid())');
  assert r = 'P0002', 'B deleted A''s draft: ' || r;
  assert pg_temp.left_() = before, 'something was deleted by a refused call: ' || pg_temp.left_();

  -- A deletes a1 (pinned) and a3 (Public), with a request id: both gone, a2 moves to pin 1.
  r := pg_temp.try(a, format('select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a1'',''f5f5f5f5-0000-4000-8000-0000000001a3'']::uuid[], ''public'', %L)', req));
  assert r = 'ok:2', 'delete 2: ' || r;
  assert pg_temp.left_() = '1a2,1a4,1a5,2a1,3a1 | 4d1,4d2,4de', 'after delete 2: ' || pg_temp.left_();
  assert (select string_agg(right(stack_id::text, 3) || '@' || position, ',') from public.profile_pins where owner_id = a) = '1a2@1', 'pins after delete';
  -- The same request again (a lost answer): the first result, nothing more deleted (even with the order changed).
  r := pg_temp.try(a, format('select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a3'',''f5f5f5f5-0000-4000-8000-0000000001a1'']::uuid[], ''public'', %L)', req));
  assert r = 'ok:2', 'retry: ' || r;
  -- The same request id with a different set: refused, nothing deleted.
  r := pg_temp.try(a, format('select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a4'']::uuid[], ''public'', %L)', req));
  assert r = '22023', 'reused request id accepted: ' || r;
  r := pg_temp.try(a, format('select public.delete_drafts(array[''f5f5f5f5-0000-4000-8000-0000000004d1'']::uuid[], %L)', req));
  assert r = '22023', 'request id reused for drafts accepted: ' || r;
  -- Already deleted (a new request with a deleted id): refused, nothing else deleted.
  r := pg_temp.try(a, 'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a1'',''f5f5f5f5-0000-4000-8000-0000000001a4'']::uuid[], ''public'', gen_random_uuid())');
  assert r = 'P0002', 'already deleted accepted: ' || r;
  assert pg_temp.left_() = '1a2,1a4,1a5,2a1,3a1 | 4d1,4d2,4de', 'after refused: ' || pg_temp.left_();
  -- The hidden list: Private and Invite Only together.
  r := pg_temp.try(a, 'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000002a1'',''f5f5f5f5-0000-4000-8000-0000000003a1'']::uuid[], ''hidden'', gen_random_uuid())');
  assert r = 'ok:2', 'hidden list: ' || r;

  -- Drafts: d1 and the edit draft de; a5 (de's live Stack) stays.
  r := pg_temp.try(a, 'select public.delete_drafts(array[''f5f5f5f5-0000-4000-8000-0000000004de'',''f5f5f5f5-0000-4000-8000-0000000004d1'']::uuid[], gen_random_uuid())');
  assert r = 'ok:2', 'drafts: ' || r;
  assert pg_temp.left_() = '1a2,1a4,1a5 | 4d2', 'after drafts: ' || pg_temp.left_();

  -- Signed out: refused (no execute for anon).
  set local role anon;
  begin
    perform public.delete_stacks(array['f5f5f5f5-0000-4000-8000-0000000001a4']::uuid[], 'public', gen_random_uuid());
    assert false, 'anon allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
  r := pg_temp.try(null, 'select public.delete_stacks(array[''f5f5f5f5-0000-4000-8000-0000000001a4'']::uuid[], ''public'', gen_random_uuid())');
  assert r = '42501', 'no session allowed: ' || r;
  -- Clients can't read the request log.
  r := pg_temp.try(a, 'select count(*)::text from private.bulk_deletes');
  assert r = '42501', 'request log readable: ' || r;
  assert pg_temp.left_() = '1a2,1a4,1a5 | 4d2', 'final: ' || pg_temp.left_();
end $$;

\echo 'bulk_delete.test.sql: all checks passed'
rollback;
