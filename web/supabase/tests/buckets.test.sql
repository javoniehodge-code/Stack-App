-- Regression tests for 20261213000000_buckets.sql (party-mode-build-plan.md › Phase 4, BD-1 to BD-9; BD-10 is
-- buckets_concurrency.sh), as changed by 20261222000000_buckets_private.sql (every bucket private, none listed for
-- anyone else) and 20261223000000_bucket_tools.sql (a pick in several buckets; a bucket opens from its link). Run only on a disposable test database that has it applied (never on live). Everything
-- runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/buckets.test.sql

begin;

-- A (the bucket owner), B (an author), C (blocks A).
insert into auth.users (id, email) values
  ('b0c0e700-0000-4000-8000-0000000000a1', 'bk.a@stack.test'),
  ('b0c0e700-0000-4000-8000-0000000000b1', 'bk.b@stack.test'),
  ('b0c0e700-0000-4000-8000-0000000000c1', 'bk.c@stack.test');
insert into public.profiles (id, handle, name) values
  ('b0c0e700-0000-4000-8000-0000000000a1', 'bka', 'Alex Rivera'),
  ('b0c0e700-0000-4000-8000-0000000000b1', 'bkb', 'Renata Diaz'),
  ('b0c0e700-0000-4000-8000-0000000000c1', 'bkc', 'Cee')
on conflict (id) do nothing;
insert into public.blocks (blocker_id, blocked_id) values ('b0c0e700-0000-4000-8000-0000000000c1', 'b0c0e700-0000-4000-8000-0000000000a1');

-- A Stack with the given picks (ids end in the given two letters).
create function pg_temp.stack(id uuid, author uuid, vis text, st text, picks jsonb) returns void language sql as $$
  insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
  values (id, author, 'Bucket test ' || right(id::text, 3), jsonb_build_array(jsonb_build_object('label', null, 'lines', picks)), st, vis,
          jsonb_array_length(picks)) $$;
-- Picks by name (p1, q1, …); their ids are hex.
create function pg_temp.pid(n text) returns uuid language sql immutable as $$
  select ('b0c0e700-0000-4000-8000-00000000' || case n when 'p1' then '0001' when 'p2' then '0002' when 'p3' then '0003'
    when 'q1' then '0011' when 'u1' then '0021' when 'd1' then '0031' when 'x1' then '0041' when 'x2' then '0042'
    when 'a1' then '0051' when 'c1' then '0061' when 'a2' then '0052' when 'a3' then '0053' when 'y1' then '0071'
    when 'y2' then '0072' else '00ff' end)::uuid $$;
create function pg_temp.pname(id uuid) returns text language sql immutable as $$
  select case right(id::text, 4) when '0001' then 'p1' when '0002' then 'p2' when '0003' then 'p3' when '0021' then 'u1'
    when '0041' then 'x1' when '0042' then 'x2' when '0051' then 'a1' else right(id::text, 4) end $$;
create function pg_temp.pick(n text, txt text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.pid(n), 'text', txt, 'link', null, 'format', 'num') || extra $$;
-- B's: s1 Public (p1 with a note, tags and a link; p2 with links; p3), sp Private (q1), su Invite Only (u1), sd draft
-- (d1), s2 Public (x1, x2); A's: sa Private (a1); C's: sc Public (c1).
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005b1', 'b0c0e700-0000-4000-8000-0000000000b1', 'public', 'published',
  jsonb_build_array(pg_temp.pick('p1', 'Licoreria Limantour', '{"note":"No menu","tags":["Must-do","$$"],"link":"https://limantour.tech"}'),
                    pg_temp.pick('p2', 'Departamento', '{"links":[{"url":"https://depa.mx","name":"Depa"}]}'),
                    pg_temp.pick('p3', 'Baltra Bar')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005b2', 'b0c0e700-0000-4000-8000-0000000000b1', 'private', 'published', jsonb_build_array(pg_temp.pick('q1', 'Secret')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005b3', 'b0c0e700-0000-4000-8000-0000000000b1', 'unlisted', 'published', jsonb_build_array(pg_temp.pick('u1', 'Invite pick')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005b4', 'b0c0e700-0000-4000-8000-0000000000b1', 'public', 'draft', jsonb_build_array(pg_temp.pick('d1', 'Draft pick')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005b5', 'b0c0e700-0000-4000-8000-0000000000b1', 'public', 'published',
  jsonb_build_array(pg_temp.pick('x1', 'Stays'), pg_temp.pick('x2', 'Goes')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005a1', 'b0c0e700-0000-4000-8000-0000000000a1', 'private', 'published', jsonb_build_array(pg_temp.pick('a1', 'My own secret')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005c1', 'b0c0e700-0000-4000-8000-0000000000c1', 'public', 'published', jsonb_build_array(pg_temp.pick('c1', 'Cee pick')));
-- For BD-8b, with everything a leak would show: A's sa2 Private (a2, a3); B's s3 Public, made Private after it's added
-- (y1, y2).
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005a2', 'b0c0e700-0000-4000-8000-0000000000a1', 'private', 'published',
  jsonb_build_array(pg_temp.pick('a2', 'Hidden heading A2', '{"note":"Secret note","tags":["Hidden gem"],"link":"https://secret.example"}'),
                    pg_temp.pick('a3', 'Hidden heading A3', '{"note":"Secret note","links":[{"url":"https://secret.example"}]}')));
select pg_temp.stack('b0c0e700-0000-4000-8000-0000000005b6', 'b0c0e700-0000-4000-8000-0000000000b1', 'public', 'published',
  jsonb_build_array(pg_temp.pick('y1', 'Later private Y1', '{"note":"Secret note","tags":["$$"],"link":"https://secret.example"}'),
                    pg_temp.pick('y2', 'Later private Y2', '{"note":"Secret note"}')));

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated, anon;
-- Runs `q` as `uid` (null: signed out, as anon); returns null, or the error's code.
create function pg_temp.try(uid uuid, q text) returns text language plpgsql as $$
declare code text;
begin
  perform pg_temp.as_user(uid);
  if uid is null then set local role anon; else set local role authenticated; end if;
  begin
    execute q;
    reset role;
    return null;
  exception when others then
    get stacked diagnostics code = returned_sqlstate;
    reset role;
    return code;
  end;
end $$;
-- The value of `q` as `uid` (null: signed out).
create function pg_temp.val(uid uuid, q text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.as_user(uid);
  if uid is null then set local role anon; else set local role authenticated; end if;
  execute q into r;
  reset role;
  return r;
end $$;
create function pg_temp.picks(variadic ids text[]) returns text language sql as $$
  select jsonb_agg(jsonb_build_object('stack', split_part(x, ':', 1), 'pick', pg_temp.pid(split_part(x, ':', 2))))::text
    from unnest(ids) x $$;
-- A's items, by pick, as bucket-slug/place/done: "p1@trip#1 …" in place order.
create function pg_temp.items() returns text language sql as $$
  select coalesce(string_agg(pg_temp.pname(i.pick_id) || '@' || coalesce(b.slug, 'unsorted') || '#' || i.position || case when i.done_at is not null then '✓' else '' end,
                             ' ' order by coalesce(b.slug, 'unsorted'), i.position), '')
    from public.bucket_items i left join public.buckets b on b.id = i.bucket_id
   where i.owner_id = 'b0c0e700-0000-4000-8000-0000000000a1' $$;

do $test$
declare
  a  uuid := 'b0c0e700-0000-4000-8000-0000000000a1';
  b  uuid := 'b0c0e700-0000-4000-8000-0000000000b1';
  c  uuid := 'b0c0e700-0000-4000-8000-0000000000c1';
  s1 text := 'b0c0e700-0000-4000-8000-0000000005b1';
  sp text := 'b0c0e700-0000-4000-8000-0000000005b2';
  su text := 'b0c0e700-0000-4000-8000-0000000005b3';
  sd text := 'b0c0e700-0000-4000-8000-0000000005b4';
  s2 text := 'b0c0e700-0000-4000-8000-0000000005b5';
  sa text := 'b0c0e700-0000-4000-8000-0000000005a1';
  sc text := 'b0c0e700-0000-4000-8000-0000000005c1';
  yellow text := 'oklch(86% 0.13 85)';
  pink   text := 'oklch(85% 0.1 340)';
  trip uuid; gigs uuid; open_ uuid; other uuid;
  r text;
  j jsonb; n0 bigint;
begin
  -- BD-1: new buckets are Private, with a slug from the name, unique per owner, never `unsorted`.
  trip := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L)', 'Mexico City trip', '🌮', yellow));
  assert pg_temp.val(a, format('select visibility || '' '' || slug from public.buckets where id = %L', trip)) = 'private mexico-city-trip', 'BD-1 default';
  gigs := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L, %L)', ' Mexico City trip ', '🎤', pink, 'unlisted'));
  assert pg_temp.val(a, format('select name || ''|'' || slug from public.buckets where id = %L', gigs)) = 'Mexico City trip|mexico-city-trip-2', 'BD-1 second slug';
  assert pg_temp.val(a, format('select slug from public.create_bucket(%L, %L, %L)', 'Unsorted', '🗂️', yellow)) = 'unsorted-bucket', 'BD-1 unsorted slug';
  assert pg_temp.val(a, format('select slug from public.create_bucket(%L, %L, %L)', '!!!', '⭐', yellow)) = 'bucket', 'BD-1 empty slug';
  open_ := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L, %L)', 'Open one', '⭐', yellow, 'public'));
  foreach r in array array[
      format('select public.create_bucket(%L, %L, %L)', '', '⭐', yellow),
      format('select public.create_bucket(%L, %L, %L)', repeat('x', 41), '⭐', yellow),
      format('select public.create_bucket(%L, %L, %L)', 'Name', '', yellow),
      format('select public.create_bucket(%L, %L, %L)', 'Name', '⭐', 'red'),
      format('select public.create_bucket(%L, %L, %L, %L)', 'Name', '⭐', yellow, 'friends')] loop
    assert pg_temp.try(a, r) = '22023', 'BD-1 refused: ' || r;
  end loop;
  update public.buckets set created_at = now() - (case slug when 'mexico-city-trip' then 5 when 'mexico-city-trip-2' then 4 when 'unsorted-bucket' then 3 when 'bucket' then 2 else 1 end) * interval '1 minute'
   where owner_id = a;
  -- Renaming keeps the slug; someone else's bucket can't be edited.
  assert pg_temp.val(a, format('select slug from public.update_bucket(%L, %L, %L, %L, %L)', gigs, '2026 Concerts', '🎤', pink, 'unlisted')) = 'mexico-city-trip-2', 'BD-1 rename slug';
  assert pg_temp.try(b, format('select public.update_bucket(%L, %L, %L, %L, %L)', gigs, 'Mine now', '🎤', pink, 'public')) = 'P0002', 'BD-1 B edits A''s';
  assert pg_temp.try(null, format('select public.create_bucket(%L, %L, %L)', 'Anon', '⭐', yellow)) = '42501', 'BD-1 signed out creates';

  -- BD-2: no direct writes, for anyone.
  foreach r in array array[
      format('insert into public.buckets (owner_id, name, emoji, color, slug) values (%L, %L, %L, %L, %L)', a, 'Direct', '⭐', yellow, 'direct'),
      format('update public.buckets set name = %L where id = %L', 'Hacked', trip),
      format('delete from public.buckets where id = %L', trip),
      format('insert into public.bucket_items (owner_id, bucket_id, pick_id, copy, position) values (%L, %L, gen_random_uuid(), ''{}'', 1)', a, trip),
      'update public.bucket_items set done_at = now()',
      'delete from public.bucket_items'] loop
    assert pg_temp.try(a, r) = '42501', 'BD-2 direct write: ' || r;
  end loop;

  -- BD-4: adding picks: the copy is taken on the server; places in order; open Stacks and existing picks only.
  j := pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks(s1 || ':p1', s1 || ':p2', su || ':u1')));
  assert j = '{"kept": 0, "added": 3, "moved": 0}', 'BD-4 added: ' || j;
  assert pg_temp.items() = 'p1@mexico-city-trip#1 p2@mexico-city-trip#2 u1@mexico-city-trip#3', 'BD-4 places: ' || pg_temp.items();
  j := (select copy from public.bucket_items where owner_id = a and pick_id = pg_temp.pid('p1'));
  assert j = '{"link": "https://limantour.tech", "note": "No menu", "tags": ["Must-do", "$$"], "author": "Renata", "heading": "Licoreria Limantour", "stack_title": "Bucket test 5b1"}'::jsonb, 'BD-4 copy p1: ' || j;
  assert (select copy->>'link' from public.bucket_items where owner_id = a and pick_id = pg_temp.pid('p2')) = 'https://depa.mx', 'BD-4 copy p2 link';
  foreach r in array array[
      format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks(sp || ':q1')),
      format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks(sd || ':d1')),
      format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks(s1 || ':zz')),
      format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks(sc || ':c1')),
      format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks('b0c0e700-0000-4000-8000-0000000009f9:00p1'))] loop
    assert pg_temp.try(a, r) = 'P0002', 'BD-4 refused: ' || r;
  end loop;
  assert pg_temp.try(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, '[]')) = '22023', 'BD-4 none';
  assert pg_temp.try(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip,
           (select jsonb_agg(jsonb_build_object('stack', s1, 'pick', gen_random_uuid())) from generate_series(1, 101)))) = '22023', 'BD-4 too many';
  assert pg_temp.try(b, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', trip, pg_temp.picks(s1 || ':p3'))) = 'P0002', 'BD-4 into A''s bucket';
  -- A's own Private Stack's pick is fine for A.
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', open_, pg_temp.picks(sa || ':a1'))) = '{"kept": 0, "added": 1, "moved": 0}', 'BD-4 own private';
  -- One bucket per pick (20261226000000): saved into a second bucket, the copy moves there with its done state. Again
  -- in the same bucket is kept.
  assert pg_temp.try(a, format('select public.set_bucket_item_done((select id from public.bucket_items where pick_id = %L), true)', pg_temp.pid('p1'))) is null;
  j := pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', gigs, pg_temp.picks(s1 || ':p1', s1 || ':p3')));
  assert j = '{"kept": 0, "added": 1, "moved": 1}', 'BD-4 second bucket: ' || j;
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', gigs, pg_temp.picks(s1 || ':p1'))) = '{"kept": 1, "added": 0, "moved": 0}', 'BD-4 kept';
  assert pg_temp.items() = 'p2@mexico-city-trip#2 u1@mexico-city-trip#3 p1@mexico-city-trip-2#1✓ p3@mexico-city-trip-2#2 a1@open-one#1', 'BD-4 after: ' || pg_temp.items();
  assert (select count(*) from public.bucket_items where owner_id = a and pick_id = pg_temp.pid('p1')) = 1, 'BD-4 one copy';

  -- BD-5: done, remove, order.
  r := (select id::text from public.bucket_items where owner_id = a and pick_id = pg_temp.pid('p1') and bucket_id = gigs);
  assert pg_temp.val(a, format('select public.set_bucket_item_done(%L, false)', r)) is null, 'BD-5 to do';
  assert pg_temp.val(a, format('select public.set_bucket_item_done(%L, true)', r)) is not null, 'BD-5 done';
  assert pg_temp.try(b, format('select public.set_bucket_item_done(%L, false)', r)) = 'P0002', 'BD-5 B ticks A''s';
  assert pg_temp.val(b, format('select public.remove_bucket_items(array[%L]::uuid[])', r)) = '0', 'BD-5 B removes A''s';
  assert pg_temp.try(a, format('select public.set_bucket_order(%L, array[%L]::uuid[])', gigs, r)) = '22023', 'BD-5 order missing one';
  assert pg_temp.try(a, format('select public.set_bucket_order(%L, (select array_agg(id) from public.bucket_items where bucket_id = %L) || %L::uuid)', gigs, gigs, r)) = '22023', 'BD-5 order twice';
  assert pg_temp.try(a, format('select public.set_bucket_order(%L, (select array_agg(id order by position desc) from public.bucket_items where bucket_id = %L))', gigs, gigs)) is null, 'BD-5 order';
  assert (select string_agg(pg_temp.pname(pick_id), ' ' order by position) from public.bucket_items where bucket_id = gigs) = 'p3 p1', 'BD-5 new order';

  -- BD-3: reading. Every bucket is private, so nobody but A lists A's buckets or reads A's items directly.
  assert pg_temp.val(b, format('select count(*) from public.buckets where owner_id = %L', a)) = '0', 'BD-3 B sees';
  assert pg_temp.val(null, format('select count(*) from public.buckets where owner_id = %L', a)) = '0', 'BD-3 anon sees';
  assert pg_temp.val(c, format('select count(*) from public.buckets where owner_id = %L', a)) = '0', 'BD-3 C sees';
  assert pg_temp.val(a, format('select count(*) from public.buckets where owner_id = %L', a)) = '5', 'BD-3 A sees';
  assert pg_temp.val(b, format('select count(*) from public.bucket_items where owner_id = %L', a)) = '0', 'BD-3 B reads items';
  assert pg_temp.try(null, 'select count(*) from public.bucket_items') = '42501', 'BD-3 anon reads items';

  -- BD-8: the page. Any bucket opens from its link (Dec 15): B sees A's, with only the heading of A's Private Stack's
  -- pick; A sees it all; Unsorted is A's only; C (blocked) sees nothing.
  j := pg_temp.val(b, 'select public.bucket_page(''bka'', ''open-one'')');
  assert j->'items'->0 = ('{"id": "' || (j->'items'->0->>'id') || '", "kind": "pick", "state": "unavailable", "done_at": null, "heading": "My own secret", "position": 1}')::jsonb, 'BD-8 B''s view: ' || (j->'items'->0)::text;
  assert (j->>'mine')::boolean = false and j->'bucket'->>'name' = 'Open one', 'BD-8 B header';
  j := pg_temp.val(a, 'select public.bucket_page(''bka'', ''open-one'')');
  assert j->'items'->0->>'stack_title' = 'Bucket test 5a1' and j->'items'->0->>'state' = 'ok' and (j->>'mine')::boolean, 'BD-8 A''s view: ' || (j->'items'->0)::text;
  assert pg_temp.val(b, 'select public.bucket_page(''bka'', ''mexico-city-trip'')') is not null, 'BD-8 opens from its link for B';
  assert pg_temp.val(null, 'select public.bucket_page(''bka'', ''mexico-city-trip-2'')') is not null, 'BD-8 invite only for anon';
  assert pg_temp.val(c, 'select public.bucket_page(''bka'', ''mexico-city-trip-2'')') is null, 'BD-8 blocked';
  assert pg_temp.val(b, 'select public.bucket_page(''bka'', ''unsorted'')') is null, 'BD-8 unsorted for B';
  assert pg_temp.val(a, 'select public.bucket_page(''@BKA'', ''mexico-city-trip'')') is not null, 'BD-8 handle any case';
  j := pg_temp.val(null, 'select public.bucket_page(''bka'', ''mexico-city-trip-2'')');
  assert (select string_agg(x->>'heading', '|' order by ord) from jsonb_array_elements(j->'items') with ordinality t(x, ord)) = 'Baltra Bar|Licoreria Limantour', 'BD-8 to do before done: ' || (j->'items')::text;
  assert j->'items'->0->>'stack_path' = '/bkb/' || (select slug from public.stacks where id = s1::uuid), 'BD-8 stack path';

  -- BD-8b: signed-out visitors (no session at all) opening a Public and an Invite Only bucket whose picks come from
  -- Private Stacks (A's own, and B's made Private after they were added) get, for each item, only its id, place,
  -- whether it's done, the heading and "unavailable": no note, tags, link, Stack id, path or title, or author.
  declare
    pub uuid := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L, %L)', 'Anon public', '🎤', pink, 'public'));
    inv uuid := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L, %L)', 'Anon invite', '🎶', pink, 'unlisted'));
    page jsonb;
    slug text;
  begin
    perform pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', pub, pg_temp.picks('b0c0e700-0000-4000-8000-0000000005a2:a2', 'b0c0e700-0000-4000-8000-0000000005b6:y1')));
    perform pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', inv, pg_temp.picks('b0c0e700-0000-4000-8000-0000000005a2:a3', 'b0c0e700-0000-4000-8000-0000000005b6:y2')));
    update public.stacks set visibility = 'private' where id = 'b0c0e700-0000-4000-8000-0000000005b6';
    foreach slug in array array['anon-public', 'anon-invite'] loop
      page := pg_temp.val(null, format('select public.bucket_page(%L, %L)', 'bka', slug));
      assert page is not null and jsonb_array_length(page->'items') = 2, 'BD-8b ' || slug || ' opens: ' || coalesce(page::text, 'null');
      assert (select bool_and(array(select jsonb_object_keys(x) order by 1) = array['done_at', 'heading', 'id', 'kind', 'position', 'state']
                              and x->>'state' = 'unavailable' and (x->>'heading' like 'Hidden heading %' or x->>'heading' like 'Later private %'))
                from jsonb_array_elements(page->'items') x), 'BD-8b ' || slug || ' items: ' || (page->'items')::text;
      assert (select bool_and(array(select jsonb_object_keys(x) order by 1) = array['done_at', 'heading', 'id', 'kind', 'position', 'state'])
                from jsonb_array_elements(page->'items') x), 'BD-8b ' || slug || ' only those fields: ' || (page->'items')::text;
      assert (page->'items')::text !~ '(Secret note|secret\.example|Hidden gem|Bucket test|Renata|Alex|0000000005a2|0000000005b6|bucket-test|stack_path|stack_title|stack_id|author|pick_id|note|tags|link)',
             'BD-8b ' || slug || ' leaks: ' || (page->'items')::text;
    end loop;
    -- Someone who blocks A sees nothing of it.
    page := pg_temp.val(c, format('select public.bucket_page(%L, %L)', 'bka', 'anon-public'));
    assert page is null, 'BD-8b C (blocked) opens it';
    -- The owner still gets the whole copy.
    page := pg_temp.val(a, format('select public.bucket_page(%L, %L)', 'bka', 'anon-public'));
    assert (select bool_and(x ? 'note' and x->>'stack_title' like 'Bucket test%') from jsonb_array_elements(page->'items') x), 'BD-8b owner: ' || (page->'items')::text;
    perform pg_temp.val(a, format('select public.delete_bucket(%L)', pub));
    perform pg_temp.val(a, format('select public.delete_bucket(%L)', inv));
    delete from public.bucket_items where owner_id = a and bucket_id is null and pick_id in (pg_temp.pid('a2'), pg_temp.pid('a3'), pg_temp.pid('y1'), pg_temp.pid('y2'));
  end;

  -- BD-7: a pick removed from its Stack; the Stack made Private; the Stack deleted.
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids'' - ''back''', open_, pg_temp.picks(s2 || ':x1', s2 || ':x2'))) = '{"kept": 0, "added": 2, "moved": 0}';
  update public.stacks set sections = jsonb_build_array(jsonb_build_object('label', null, 'lines', jsonb_build_array(pg_temp.pick('x1', 'Stays')))) where id = s2::uuid;
  j := pg_temp.val(a, 'select public.bucket_page(''bka'', ''open-one'')');
  assert (select string_agg(x->>'heading' || ':' || (x->>'state'), ' ' order by (x->>'position')::int) from jsonb_array_elements(j->'items') x) = 'My own secret:ok Stays:ok Goes:removed', 'BD-7 removed: ' || (j->'items')::text;
  update public.stacks set visibility = 'private' where id = s2::uuid;
  j := pg_temp.val(b, 'select public.bucket_page(''bka'', ''open-one'')');
  assert (select string_agg(x->>'state', ' ' order by (x->>'position')::int) from jsonb_array_elements(j->'items') x) = 'unavailable ok removed', 'BD-7 B (author) still sees: ' || (j->'items')::text;
  j := pg_temp.val(a, 'select public.bucket_page(''bka'', ''open-one'')');
  assert (select string_agg(x->>'state', ' ' order by (x->>'position')::int) from jsonb_array_elements(j->'items') x) = 'ok unavailable unavailable', 'BD-7 private: ' || (j->'items')::text;
  assert j->'items'->1->>'stack_title' = 'Bucket test 5b5' and j->'items'->1->>'stack_path' is null, 'BD-7 owner keeps the copy, no link';
  delete from public.stacks where id = s2::uuid;
  assert (select count(*) from public.bucket_items where owner_id = a and stack_id is null) = 2, 'BD-7 items stay';
  j := pg_temp.val(a, 'select public.bucket_page(''bka'', ''open-one'')');
  assert (select string_agg(x->>'heading' || ':' || (x->>'state'), ' ' order by (x->>'position')::int) from jsonb_array_elements(j->'items') x) = 'My own secret:ok Stays:unavailable Goes:unavailable', 'BD-7 deleted';

  -- BD-6: deleting buckets removes them and their items (Javonie, Dec 15); Unsorted keeps what it had.
  n0 := (select count(*) from public.bucket_items where owner_id = a and bucket_id is null);
  assert pg_temp.val(a, format('select public.delete_bucket(%L)', gigs)) = (select count(*) from public.bucket_items where bucket_id = gigs)::text, 'BD-6 removed';
  assert pg_temp.val(a, format('select public.delete_bucket(%L)', trip)) = (select count(*) from public.bucket_items where bucket_id = trip)::text, 'BD-6 removed 2';
  assert (select count(*) from public.bucket_items where owner_id = a and bucket_id in (gigs, trip)) = 0, 'BD-6 items gone';
  assert (select count(*) from public.bucket_items where owner_id = a and bucket_id is null) = n0, 'BD-6 unsorted unchanged';
  assert pg_temp.try(b, format('select public.delete_bucket(%L)', open_)) = 'P0002', 'BD-6 B deletes A''s';

  -- BD-9: tiles. A: every bucket newest first, then Unsorted; B and signed out: Public ones; C: none.
  assert pg_temp.val(a, format('select string_agg(slug || '':'' || left_count || ''/'' || done_count, '' '') from public.bucket_tiles(%L)', a))
         = 'open-one:3/0 bucket:0/0 unsorted-bucket:0/0', 'BD-9 A (Unsorted is empty, so no tile): ' || pg_temp.val(a, format('select string_agg(slug || '':'' || left_count || ''/'' || done_count, '' '') from public.bucket_tiles(%L)', a));
  assert pg_temp.val(b, format('select count(*) from public.bucket_tiles(%L)', a)) = '0', 'BD-9 B (nothing listed)';
  assert pg_temp.val(null, format('select count(*) from public.bucket_tiles(%L)', a)) = '0', 'BD-9 anon (nothing listed)';
  assert pg_temp.val(c, format('select count(*) from public.bucket_tiles(%L)', a)) = '0', 'BD-9 C';
end $test$;

\echo 'buckets.test.sql: all checks passed'
rollback;
