-- Regression tests for 20261210000000_profile_pins.sql (Profile v2, P5a: PIN-3 to PIN-6). Run only on a disposable test
-- database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_pins.test.sql

begin;

insert into auth.users (id, email) values
  ('d7d7d7d7-0000-4000-8000-0000000000a1', 'pins.a@stack.test'),
  ('d7d7d7d7-0000-4000-8000-0000000000b1', 'pins.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('d7d7d7d7-0000-4000-8000-0000000000a1', 'pinsa', 'Pins A'),
  ('d7d7d7d7-0000-4000-8000-0000000000b1', 'pinsb', 'Pins B')
on conflict (id) do nothing;

-- A's Stacks a1–a5 (Public), ap (Private), au (Invite Only), ad (draft); B's b1 (Public).
create function pg_temp.add(id uuid, author uuid, vis text, st text) returns void language sql as $$
  insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
  values (id, author, 'Pin test ' || left(id::text, 8) || right(id::text, 2),
          jsonb_build_array(jsonb_build_object('label', null, 'lines', jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'text', 'One', 'link', null, 'format', 'num')))),
          st, vis, 1) $$;
select pg_temp.add(('d7d7d7d7-0000-4000-8000-0000000001a' || n)::uuid, 'd7d7d7d7-0000-4000-8000-0000000000a1', 'public', 'published') from generate_series(1, 5) n;
select pg_temp.add('d7d7d7d7-0000-4000-8000-0000000002a1', 'd7d7d7d7-0000-4000-8000-0000000000a1', 'private', 'published');
select pg_temp.add('d7d7d7d7-0000-4000-8000-0000000003a1', 'd7d7d7d7-0000-4000-8000-0000000000a1', 'unlisted', 'published');
select pg_temp.add('d7d7d7d7-0000-4000-8000-0000000004a1', 'd7d7d7d7-0000-4000-8000-0000000000a1', 'public', 'draft');
select pg_temp.add('d7d7d7d7-0000-4000-8000-0000000001b1', 'd7d7d7d7-0000-4000-8000-0000000000b1', 'public', 'published');

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
create function pg_temp.pins(uid uuid) returns text language sql as $$
  select coalesce(string_agg(right(stack_id::text, 3) || '@' || position, ' ' order by position), '')
    from public.profile_pins where owner_id = uid $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.pins(uuid) to authenticated;
-- Runs `q` as the signed-in user `uid`; returns null, or the error's code and hint.
create function pg_temp.try(uid uuid, q text) returns text language plpgsql as $$
declare code text; hint text;
begin
  perform pg_temp.as_user(uid);
  set local role authenticated;
  begin
    execute q;
    reset role;
    return null;
  exception when others then
    get stacked diagnostics code = returned_sqlstate, hint = pg_exception_hint;
    reset role;
    return code || coalesce('/' || nullif(hint, ''), '');
  end;
end $$;

do $$
declare
  a uuid := 'd7d7d7d7-0000-4000-8000-0000000000a1';
  b uuid := 'd7d7d7d7-0000-4000-8000-0000000000b1';
  r text;
  bad text;
begin
  -- PIN-3: own Public Stacks pin to the end; again is a no-op; a 4th is refused with the limit message.
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a2'')') is null;
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a1'')') is null;
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a2'')') is null, 'PIN-3 repeat refused';
  assert pg_temp.pins(a) = '1a2@1 1a1@2', 'PIN-3 order/repeat: ' || pg_temp.pins(a);
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a3'')') is null;
  r := pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a4'')');
  assert r = 'P0001/pin_limit', 'PIN-3 fourth pin: ' || coalesce(r, 'accepted');
  assert pg_temp.pins(a) = '1a2@1 1a1@2 1a3@3', 'PIN-3 after fourth: ' || pg_temp.pins(a);

  -- PIN-3: B's, Private, Invite Only, draft and unknown Stacks are refused alike (B pinning, so the limit isn't hit).
  foreach bad in array array['d7d7d7d7-0000-4000-8000-0000000001a4', 'd7d7d7d7-0000-4000-8000-0000000002a1',
                             'd7d7d7d7-0000-4000-8000-0000000003a1', 'd7d7d7d7-0000-4000-8000-0000000004a1',
                             'd7d7d7d7-0000-4000-8000-0000000009a9'] loop
    r := pg_temp.try(b, format('select public.pin_stack(%L)', bad));
    assert r = '22023', 'PIN-3 B pinning ' || bad || ': ' || coalesce(r, 'accepted');
  end loop;
  assert pg_temp.pins(b) = '', 'PIN-3 B has pins';
  -- Unpin a3, for the next block.
  assert pg_temp.try(a, 'select public.unpin_stack(''d7d7d7d7-0000-4000-8000-0000000001a3'')') is null;
  -- Signed out.
  set local role anon;
  begin
    perform public.pin_stack('d7d7d7d7-0000-4000-8000-0000000001b1');
    assert false, 'PIN-3 anon allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform pg_temp.as_user(null);
  set local role authenticated;
  begin
    perform public.pin_stack('d7d7d7d7-0000-4000-8000-0000000001b1');
    assert false, 'PIN-3 no session allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

do $$
declare
  a uuid := 'd7d7d7d7-0000-4000-8000-0000000000a1';
  b uuid := 'd7d7d7d7-0000-4000-8000-0000000000b1';
  r text;
begin
  -- A has a2, a1 (a3 was unpinned above).
  assert pg_temp.pins(a) = '1a2@1 1a1@2', 'setup: ' || pg_temp.pins(a);
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a3'')') is null;

  -- PIN-4: a new order must be exactly A's pins; swaps work; unpin closes the gap; unpinning again is fine.
  assert pg_temp.try(a, 'select public.set_pin_order(array[''d7d7d7d7-0000-4000-8000-0000000001a3'',''d7d7d7d7-0000-4000-8000-0000000001a2'',''d7d7d7d7-0000-4000-8000-0000000001a1'']::uuid[])') is null;
  assert pg_temp.pins(a) = '1a3@1 1a2@2 1a1@3', 'PIN-4 reorder: ' || pg_temp.pins(a);
  foreach r in array array[
    'array[''d7d7d7d7-0000-4000-8000-0000000001a3'',''d7d7d7d7-0000-4000-8000-0000000001a2'']',                                              -- missing one
    'array[''d7d7d7d7-0000-4000-8000-0000000001a3'',''d7d7d7d7-0000-4000-8000-0000000001a2'',''d7d7d7d7-0000-4000-8000-0000000001a1'',''d7d7d7d7-0000-4000-8000-0000000001a4'']', -- an extra
    'array[''d7d7d7d7-0000-4000-8000-0000000001a3'',''d7d7d7d7-0000-4000-8000-0000000001a3'',''d7d7d7d7-0000-4000-8000-0000000001a1'']',      -- repeated
    'array[''d7d7d7d7-0000-4000-8000-0000000001a3'',''d7d7d7d7-0000-4000-8000-0000000001a2'',''d7d7d7d7-0000-4000-8000-0000000001b1'']'       -- B's
  ] loop
    assert pg_temp.try(a, format('select public.set_pin_order(%s::uuid[])', r)) = '22023', 'PIN-4 accepted ' || r;
  end loop;
  assert pg_temp.pins(a) = '1a3@1 1a2@2 1a1@3', 'PIN-4 order changed by a refused call';
  -- B can't reorder or unpin A's pins.
  assert pg_temp.try(b, 'select public.set_pin_order(array[''d7d7d7d7-0000-4000-8000-0000000001a1'',''d7d7d7d7-0000-4000-8000-0000000001a2'',''d7d7d7d7-0000-4000-8000-0000000001a3'']::uuid[])') = '22023';
  assert pg_temp.try(b, 'select public.unpin_stack(''d7d7d7d7-0000-4000-8000-0000000001a2'')') is null;
  assert pg_temp.pins(a) = '1a3@1 1a2@2 1a1@3', 'PIN-4 B changed A''s pins';
  assert pg_temp.try(a, 'select public.unpin_stack(''d7d7d7d7-0000-4000-8000-0000000001a2'')') is null;
  assert pg_temp.try(a, 'select public.unpin_stack(''d7d7d7d7-0000-4000-8000-0000000001a2'')') is null;
  assert pg_temp.pins(a) = '1a3@1 1a1@2', 'PIN-4 unpin gap: ' || pg_temp.pins(a);
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a2'')') is null;
  assert pg_temp.pins(a) = '1a3@1 1a1@2 1a2@3', 'PIN-4 re-pin appends: ' || pg_temp.pins(a);

  -- PIN-5: as A: Invite Only (the Stack sheet), Private (publishing an edit), unpublished and deleted all unpin and
  -- close the gap.
  r := pg_temp.try(a, 'select public.set_stack_visibility(''d7d7d7d7-0000-4000-8000-0000000001a3'', ''unlisted'')');
  assert r is null, 'PIN-5 Stack sheet: ' || r;
  assert pg_temp.pins(a) = '1a1@1 1a2@2', 'PIN-5 Invite Only: ' || pg_temp.pins(a);
  -- Public again doesn't re-pin.
  assert pg_temp.try(a, 'select public.set_stack_visibility(''d7d7d7d7-0000-4000-8000-0000000001a3'', ''public'')') is null;
  assert pg_temp.pins(a) = '1a1@1 1a2@2', 'PIN-5 Public again re-pinned';
  r := pg_temp.try(a, $q$select public.publish_stack_edit('d7d7d7d7-0000-4000-8000-0000000001a1', null, 'Edited', '',
         (select sections from public.stacks where id = 'd7d7d7d7-0000-4000-8000-0000000001a1'), 'private', '🌮', 'oklch(86% 0.13 85)', false, '',
         array[]::text[], gen_random_uuid(), true)$q$);
  assert r is null, 'PIN-5 editor publish: ' || r;
  assert pg_temp.pins(a) = '1a2@1', 'PIN-5 Private: ' || pg_temp.pins(a);
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a4'')') is null;
  assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a5'')') is null;
  update public.stacks set status = 'draft' where id = 'd7d7d7d7-0000-4000-8000-0000000001a2';
  assert pg_temp.pins(a) = '1a4@1 1a5@2', 'PIN-5 unpublished: ' || pg_temp.pins(a);
  assert pg_temp.try(a, 'delete from public.stacks where id = ''d7d7d7d7-0000-4000-8000-0000000001a4''') is null;
  assert pg_temp.pins(a) = '1a5@1', 'PIN-5 deleted: ' || pg_temp.pins(a);
  -- Publishing an edit that keeps the Stack Public keeps the pin, and its first-published date.
  r := pg_temp.try(a, $q$select public.publish_stack_edit('d7d7d7d7-0000-4000-8000-0000000001a5', null, 'Renamed', '',
         (select sections from public.stacks where id = 'd7d7d7d7-0000-4000-8000-0000000001a5'), 'public', '🌮', 'oklch(86% 0.13 85)', false, '',
         array[]::text[], gen_random_uuid(), true)$q$);
  assert r is null, 'PIN-5 Public edit: ' || r;
  assert pg_temp.pins(a) = '1a5@1', 'PIN-5 Public edit unpinned';
  -- The older save_stack (a stale app) making it Private: unpinned too.
  r := pg_temp.try(a, $q$select public.save_stack('d7d7d7d7-0000-4000-8000-0000000001a5', 'Renamed',
         (select sections from public.stacks where id = 'd7d7d7d7-0000-4000-8000-0000000001a5'), array[]::text[], 'published',
         null, 'numbered', '', 'private', '', null)$q$);
  assert pg_temp.pins(a) = '' or r is not null, 'PIN-5 save_stack left the pin: ' || pg_temp.pins(a);
  if r is null then
    assert pg_temp.try(a, 'select public.set_stack_visibility(''d7d7d7d7-0000-4000-8000-0000000001a5'', ''public'')') is null;
    assert pg_temp.try(a, 'select public.pin_stack(''d7d7d7d7-0000-4000-8000-0000000001a5'')') is null;
  end if;
  -- Never a pin on a Stack that isn't published and Public.
  assert not exists (select 1 from public.profile_pins p join public.stacks s on s.id = p.stack_id
                      where s.status <> 'published' or s.visibility <> 'public'), 'PIN-5 a non-Public pin exists';

  -- PIN-6: no direct writes; the old featured columns and set_stack_order are refused.
  foreach r in array array[
    'insert into public.profile_pins (owner_id, stack_id, position) values (''d7d7d7d7-0000-4000-8000-0000000000a1'', ''d7d7d7d7-0000-4000-8000-0000000001a3'', 2)',
    'update public.profile_pins set position = 2',
    'delete from public.profile_pins',
    'update public.profiles set pinned_stack_id = ''d7d7d7d7-0000-4000-8000-0000000002a1'' where id = ''d7d7d7d7-0000-4000-8000-0000000000a1''',
    'update public.profiles set pin_note = ''hi'' where id = ''d7d7d7d7-0000-4000-8000-0000000000a1''',
    'select public.set_stack_order(array[''d7d7d7d7-0000-4000-8000-0000000001a3'']::uuid[])'
  ] loop
    assert pg_temp.try(a, r) = '42501', 'PIN-6 allowed: ' || r;
  end loop;
  assert pg_temp.pins(a) = '1a5@1', 'PIN-6 pins changed';
  -- The rest of the profile still saves.
  assert pg_temp.try(a, 'update public.profiles set bio = ''Still saves'' where id = ''d7d7d7d7-0000-4000-8000-0000000000a1''') is null;

  -- Pins read with their Stack: B sees A's Public pin; nobody sees a pin row for a Stack they can't see.
  perform pg_temp.as_user(b);
  set local role authenticated;
  assert (select count(*) from public.profile_pins where owner_id = a) = 1, 'B can''t read A''s pin';
  reset role;
  set local role anon;
  assert (select count(*) from public.profile_pins where owner_id = a) = 1, 'signed out can''t read A''s pin';
  reset role;
end $$;

\echo 'profile_pins.test.sql: all checks passed'
rollback;
