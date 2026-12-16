-- Regression tests for 20261223000000_bucket_tools.sql (docs/bucket-tools-spec.md › 11). Disposable test database
-- only (never live); one transaction, rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/bucket_tools.test.sql

begin;

insert into auth.users (id, email) values
  ('b7700000-0000-4000-8000-0000000000a1', 'bt.a@stack.test'),
  ('b7700000-0000-4000-8000-0000000000b1', 'bt.b@stack.test'),
  ('b7700000-0000-4000-8000-0000000000c1', 'bt.c@stack.test');
insert into public.profiles (id, handle, name) values
  ('b7700000-0000-4000-8000-0000000000a1', 'bta', 'Tool Owner'),
  ('b7700000-0000-4000-8000-0000000000b1', 'btb', 'Other Person'),
  ('b7700000-0000-4000-8000-0000000000c1', 'btc', 'Blocker')
on conflict (id) do nothing;
insert into public.blocks (blocker_id, blocked_id) values ('b7700000-0000-4000-8000-0000000000c1', 'b7700000-0000-4000-8000-0000000000a1');
insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
values ('b7700000-0000-4000-8000-0000000005b1', 'b7700000-0000-4000-8000-0000000000b1', 'Tools stack',
        jsonb_build_array(jsonb_build_object('label', null, 'lines', jsonb_build_array(
          jsonb_build_object('id', 'b7700000-0000-4000-8000-000000000001', 'text', 'One', 'note', 'First note', 'link', null, 'format', 'num'),
          jsonb_build_object('id', 'b7700000-0000-4000-8000-000000000002', 'text', 'Two', 'link', null, 'format', 'num')))),
        'published', 'public', 2);

create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true) $$;
grant execute on function pg_temp.as_user(uuid) to authenticated, anon;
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
create function pg_temp.val(uid uuid, q text) returns text language plpgsql as $$
declare r text;
begin
  perform pg_temp.as_user(uid);
  if uid is null then set local role anon; else set local role authenticated; end if;
  execute q into r;
  reset role;
  return r;
end $$;
-- A bucket's items as "heading[✓]" in place order (to do first, then done), as the page shows them.
create function pg_temp.list(bucket uuid) returns text language sql as $$
  select coalesce(string_agg(copy->>'heading' || case when done_at is not null then '✓' else '' end, ' ' order by done_at is not null, position), '')
    from public.bucket_items where owner_id = 'b7700000-0000-4000-8000-0000000000a1' and bucket_id is not distinct from bucket $$;

do $test$
declare
  a  uuid := 'b7700000-0000-4000-8000-0000000000a1';
  b  uuid := 'b7700000-0000-4000-8000-0000000000b1';
  c  uuid := 'b7700000-0000-4000-8000-0000000000c1';
  s  text := 'b7700000-0000-4000-8000-0000000005b1';
  p1 text := 'b7700000-0000-4000-8000-000000000001';
  p2 text := 'b7700000-0000-4000-8000-000000000002';
  yellow text := 'oklch(86% 0.13 85)';
  trip uuid; food uuid; bs uuid;
  n1 uuid; n2 uuid; i1 uuid;
  j jsonb;
  r text;
begin
  trip := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L)', 'Trip', '🌮', yellow));
  food := pg_temp.val(a, format('select id from public.create_bucket(%L, %L, %L)', 'Food', '🍜', yellow));
  bs := pg_temp.val(b, format('select id from public.create_bucket(%L, %L, %L)', 'B''s', '⭐', yellow));

  -- 1. A pick in two buckets: a copy each, own done state; the same bucket again is kept.
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids''', trip, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1), jsonb_build_object('stack', s, 'pick', p2)))) = '{"kept": 0, "added": 2, "moved": 0}', 'T1 trip';
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids''', food, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1)))) = '{"kept": 0, "added": 1, "moved": 0}', 'T1 food';
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids''', food, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1)))) = '{"kept": 1, "added": 0, "moved": 0}', 'T1 kept';
  i1 := (select id from public.bucket_items where owner_id = a and bucket_id = trip and pick_id = p1::uuid);
  perform pg_temp.val(a, format('select public.set_bucket_item_done(%L, true)', i1));
  assert pg_temp.list(trip) = 'Two One✓' and pg_temp.list(food) = 'One', 'T1 own done: ' || pg_temp.list(trip) || ' / ' || pg_temp.list(food);
  perform pg_temp.val(a, format('select public.remove_bucket_items(array[%L]::uuid[])', i1));
  assert pg_temp.list(trip) = 'Two' and pg_temp.list(food) = 'One', 'T1 removed from one only';
  perform pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids''', trip, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1))));
  -- 1b. The answer's ids are only the copies this call made (20261225000000): p1 is already in Food (saved
  -- "elsewhere" above), so saving p1 + p2 there names p2's new copy only, and Undo of them leaves p1's copy alone.
  assert pg_temp.val(a, format('select public.add_bucket_picks(%L, %L)->''ids''', food, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1)))) = '[]', 'T1b kept: no ids';
  r := pg_temp.val(a, format('select public.add_bucket_picks(%L, %L)->''ids''', food, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1), jsonb_build_object('stack', s, 'pick', p2))));
  assert r = jsonb_build_array((select id from public.bucket_items where owner_id = a and bucket_id = food and pick_id = p2::uuid))::text, 'T1b ids: the new copy only: ' || r;
  perform pg_temp.val(a, format('select public.remove_bucket_items(array[%L]::uuid[])', (select id from public.bucket_items where owner_id = a and bucket_id = food and pick_id = p2::uuid)));
  assert pg_temp.list(food) = 'One', 'T1b undo keeps the copy made elsewhere: ' || pg_temp.list(food);

  -- 2. Typed items: top of To do; after a given item; heading 1–200; kind note, state ok, no Stack.
  n1 := pg_temp.val(a, format('select public.add_bucket_note(%L, %L)', trip, '  Book the hotel  '));
  assert pg_temp.list(trip) = 'Book the hotel Two One', 'T2 top: ' || pg_temp.list(trip);
  n2 := pg_temp.val(a, format('select public.add_bucket_note(%L, %L, %L)', trip, 'Pack light', n1));
  assert pg_temp.list(trip) = 'Book the hotel Pack light Two One', 'T2 after: ' || pg_temp.list(trip);
  assert pg_temp.try(a, format('select public.add_bucket_note(%L, %L)', trip, '   ')) = '22023', 'T2 empty';
  assert pg_temp.try(a, format('select public.add_bucket_note(%L, %L)', trip, repeat('x', 201))) = '22023', 'T2 too long';
  assert pg_temp.try(a, format('select public.add_bucket_note(%L, %L)', bs, 'Into B''s')) = 'P0002', 'T2 someone else''s bucket';
  assert pg_temp.try(b, format('select public.add_bucket_note(%L, %L, %L)', bs, 'After A''s', n1)) = 'P0002', 'T2 after someone else''s item';
  assert pg_temp.try(null, format('select public.add_bucket_note(%L, %L)', trip, 'Anon')) = '42501', 'T2 signed out';
  assert pg_temp.val(a, 'select public.add_bucket_note(null, ''Unsorted note'')') is not null, 'T2 into Unsorted';
  j := pg_temp.val(a, 'select public.bucket_page(''bta'', ''trip'')');
  assert j->'items'->0->>'kind' = 'note' and j->'items'->0->>'state' = 'ok' and j->'items'->0->>'stack_path' is null
     and j->'items'->2->>'kind' = 'pick', 'T2 page: ' || (j->'items')::text;

  -- 3. Edit your copy only.
  perform pg_temp.val(a, format('select public.update_bucket_item(%L, %L, %L)', (select id from public.bucket_items where bucket_id = food), ' Uno ', ' Mine now '));
  assert (select copy->>'heading' || '|' || (copy->>'note') from public.bucket_items where bucket_id = food) = 'Uno|Mine now', 'T3 edited';
  assert (select copy->>'heading' || '|' || (copy->>'note') from public.bucket_items where bucket_id = trip and pick_id = p1::uuid) = 'One|First note', 'T3 other copy untouched';
  assert (select sections->0->'lines'->0->>'text' from public.stacks where id = s::uuid) = 'One', 'T3 Stack untouched';
  perform pg_temp.val(a, format('select public.update_bucket_item(%L, %L, %L)', n1, 'Book the hotel', ''));
  assert (select copy->'note' from public.bucket_items where id = n1) = 'null'::jsonb, 'T3 empty note is none';
  assert pg_temp.try(a, format('select public.update_bucket_item(%L, %L, null)', n1, '')) = '22023', 'T3 empty heading';
  assert pg_temp.try(a, format('select public.update_bucket_item(%L, %L, %L)', n1, 'x', repeat('y', 501))) = '22023', 'T3 long note';
  assert pg_temp.try(b, format('select public.update_bucket_item(%L, %L, null)', n1, 'Hacked')) = 'P0002', 'T3 someone else''s item';

  -- 4. Move: to the end of the target in order; a pick the target has is only taken out of the source.
  j := (select jsonb_agg(id order by position) from public.bucket_items where bucket_id = trip and copy->>'heading' in ('Pack light', 'One'));
  assert pg_temp.val(a, format('select public.move_bucket_items(%L, %L)', (select array_agg(x::uuid) from jsonb_array_elements_text(j) x), food)) = '2', 'T4 moved';
  assert pg_temp.list(trip) = 'Book the hotel Two', 'T4 source: ' || pg_temp.list(trip);
  assert pg_temp.list(food) = 'Uno Pack light', 'T4 target (One already there): ' || pg_temp.list(food);
  assert pg_temp.val(a, format('select public.move_bucket_items(array[%L]::uuid[], null)', n2)) = '1', 'T4 to Unsorted';
  assert pg_temp.list(null) like '%Pack light', 'T4 Unsorted end: ' || pg_temp.list(null);
  assert pg_temp.try(a, format('select public.move_bucket_items(array[%L]::uuid[], %L)', n1, bs)) = 'P0002', 'T4 into someone else''s';
  assert pg_temp.val(b, format('select public.move_bucket_items(array[%L]::uuid[], %L)', n1, bs)) = '0', 'T4 someone else''s items';
  assert pg_temp.list(trip) = 'Book the hotel Two', 'T4 B moved nothing';
  -- A done item lands in the target's To do; a pick the target already has keeps the target's own done state.
  perform pg_temp.val(a, format('select public.set_bucket_item_done((select id from public.bucket_items where bucket_id = %L and copy->>''heading'' = ''Two''), true)', trip));
  perform pg_temp.val(a, format('select public.set_bucket_item_done((select id from public.bucket_items where bucket_id = %L and copy->>''heading'' = ''Uno''), true)', food));
  perform pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids''', trip, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1))));
  assert pg_temp.list(trip) = 'Book the hotel One Two✓', 'T4b set up: ' || pg_temp.list(trip);
  j := (select jsonb_agg(id order by position) from public.bucket_items where bucket_id = trip and copy->>'heading' in ('Two', 'One'));
  assert pg_temp.val(a, format('select public.move_bucket_items(%L, %L)', (select array_agg(x::uuid) from jsonb_array_elements_text(j) x), food)) = '2', 'T4b moved';
  assert pg_temp.list(food) = 'Two Uno✓', 'T4b target: ' || pg_temp.list(food);
  assert pg_temp.list(trip) = 'Book the hotel', 'T4b source: ' || pg_temp.list(trip);

  -- 5. Sources switch: off by default, per bucket, Unsorted on the profile; only the owner sees it on.
  assert (pg_temp.val(a, 'select public.bucket_page(''bta'', ''trip'')')::jsonb->'bucket'->>'show_sources') = 'false', 'T5 default';
  perform pg_temp.val(a, format('select public.set_bucket_show_sources(%L, true)', trip));
  assert (pg_temp.val(a, 'select public.bucket_page(''bta'', ''trip'')')::jsonb->'bucket'->>'show_sources') = 'true', 'T5 on';
  assert (pg_temp.val(a, 'select public.bucket_page(''bta'', ''food'')')::jsonb->'bucket'->>'show_sources') = 'false', 'T5 per bucket';
  assert (pg_temp.val(b, 'select public.bucket_page(''bta'', ''trip'')')::jsonb->'bucket'->>'show_sources') = 'false', 'T5 others: off';
  perform pg_temp.val(a, 'select public.set_bucket_show_sources(null, true)');
  assert (pg_temp.val(a, 'select public.bucket_page(''bta'', ''unsorted'')')::jsonb->'bucket'->>'show_sources') = 'true', 'T5 unsorted';
  assert pg_temp.try(b, format('select public.set_bucket_show_sources(%L, false)', trip)) = 'P0002', 'T5 someone else''s';

  -- 6. Private but opens from its link: B and signed out read it (no actions); C (blocked) doesn't; nobody else lists it.
  assert pg_temp.val(b, 'select public.bucket_page(''bta'', ''trip'')') is not null, 'T6 B opens';
  assert pg_temp.val(null, 'select public.bucket_page(''bta'', ''trip'')') is not null, 'T6 anon opens';
  assert pg_temp.val(c, 'select public.bucket_page(''bta'', ''trip'')') is null, 'T6 blocked';
  assert pg_temp.val(b, 'select public.bucket_page(''bta'', ''unsorted'')') is null, 'T6 unsorted';
  assert pg_temp.val(b, format('select count(*) from public.bucket_tiles(%L)', a)) = '0', 'T6 not listed';
  assert (select visibility from public.buckets where id = trip) = 'private', 'T6 private';

  -- 7. Deleting a bucket removes its items; Unsorted and other buckets keep their own copies.
  perform pg_temp.val(a, format('select public.add_bucket_picks(%L, %L) - ''ids''', trip, jsonb_build_array(jsonb_build_object('stack', s, 'pick', p1))));
  perform pg_temp.val(a, format('select public.move_bucket_items(array[(select id from public.bucket_items where bucket_id = %L and pick_id = %L)]::uuid[], null)', food, p1));
  assert (select count(*) from public.bucket_items where owner_id = a and bucket_id is null and pick_id = p1::uuid) = 1, 'T7 one in Unsorted';
  assert pg_temp.val(a, format('select public.delete_bucket(%L)', trip))
         = (select count(*) from public.bucket_items where bucket_id = trip)::text, 'T7 returns how many went';
  assert (select count(*) from public.bucket_items where owner_id = a and bucket_id = trip) = 0, 'T7 items gone';
  assert (select count(*) from public.bucket_items where owner_id = a and bucket_id is null and pick_id = p1::uuid) = 1, 'T7 Unsorted keeps its copy';

  -- No direct writes, including the new columns.
  foreach r in array array[
      format('update public.buckets set show_sources = true where id = %L', food),
      format('update public.profiles set unsorted_show_sources = false where id = %L', a),
      format('insert into public.bucket_items (owner_id, bucket_id, kind, copy, position) values (%L, %L, ''note'', ''{}'', 1)', a, food)] loop
    assert pg_temp.try(a, r) = '42501', 'direct write: ' || r;
  end loop;
end $test$;

\echo 'bucket_tools.test.sql: all checks passed'
rollback;
