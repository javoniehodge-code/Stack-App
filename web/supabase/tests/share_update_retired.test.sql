-- V9 (create flow v4): Share update is retired. Edits never move a Stack: For you, Following (with a repost) and the
-- profile (pins, then first-published date; P5a) keep their order after a content edit, a settings-only edit and an
-- older app's apply_stack_edit with p_share, and the stored share history (shared_at, update_note, feed_at) stays as
-- it was, so Stacks shared in the past keep their place.
-- Run only on a disposable test database with every migration applied (never on live). Everything runs in one
-- transaction and is rolled back:
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/share_update_retired.test.sql

begin;

-- A writes three Stacks; B follows A and C; C reposted A's oldest one.
insert into auth.users (id, email) values
  ('e9e9e9e9-0000-4000-8000-0000000000a1', 'v9.a@stack.test'),
  ('e9e9e9e9-0000-4000-8000-0000000000b1', 'v9.b@stack.test'),
  ('e9e9e9e9-0000-4000-8000-0000000000c1', 'v9.c@stack.test');
insert into public.profiles (id, handle, name) values
  ('e9e9e9e9-0000-4000-8000-0000000000a1', 'v9a', 'V9 A'),
  ('e9e9e9e9-0000-4000-8000-0000000000b1', 'v9b', 'V9 B'),
  ('e9e9e9e9-0000-4000-8000-0000000000c1', 'v9c', 'V9 C');
insert into public.stacks (id, author_id, title, sections, status) values
  ('e9e9e9e9-0000-4000-8000-000000000051', 'e9e9e9e9-0000-4000-8000-0000000000a1', 'One',
   '[{"label":"","lines":[{"text":"First","link":null,"format":"num"}]}]', 'published'),
  ('e9e9e9e9-0000-4000-8000-000000000052', 'e9e9e9e9-0000-4000-8000-0000000000a1', 'Two',
   '[{"label":"","lines":[{"text":"First","link":null,"format":"num"}]}]', 'published'),
  ('e9e9e9e9-0000-4000-8000-000000000053', 'e9e9e9e9-0000-4000-8000-0000000000a1', 'Three',
   '[{"label":"","lines":[{"text":"First","link":null,"format":"num"}]}]', 'published');
-- History: One was published 3 days ago, Three 2 days ago; Two was published 10 days ago and shared as an update
-- 8 days ago, with a note (before the feature was retired; old enough for the old cooldown to allow another share).
-- C reposted One a day and a half ago.
update public.stacks set theme_emoji = '🌮', theme_color = 'oklch(86% 0.13 85)' where author_id = 'e9e9e9e9-0000-4000-8000-0000000000a1';
update public.stacks set published_at = now() - interval '3 days' where id = 'e9e9e9e9-0000-4000-8000-000000000051';
update public.stacks set published_at = now() - interval '10 days', shared_at = now() - interval '8 days', update_note = 'Old note'
 where id = 'e9e9e9e9-0000-4000-8000-000000000052';
update public.stacks set published_at = now() - interval '2 days' where id = 'e9e9e9e9-0000-4000-8000-000000000053';
insert into public.follows (follower_id, followee_id) values
  ('e9e9e9e9-0000-4000-8000-0000000000b1', 'e9e9e9e9-0000-4000-8000-0000000000a1'),
  ('e9e9e9e9-0000-4000-8000-0000000000b1', 'e9e9e9e9-0000-4000-8000-0000000000c1');
insert into public.reposts (user_id, stack_id, created_at) values
  ('e9e9e9e9-0000-4000-8000-0000000000c1', 'e9e9e9e9-0000-4000-8000-000000000051', now() - interval '36 hours');

-- History from before P5a: A ordered their profile by hand (Three, then One; Two has no position) and featured One.
-- The old writers are retired (P5a), so it's written here as stored data. Then A pins One (P5a's pins).
update public.stacks set profile_position = 1 where id = 'e9e9e9e9-0000-4000-8000-000000000053';
update public.stacks set profile_position = 2 where id = 'e9e9e9e9-0000-4000-8000-000000000051';
update public.profiles set pinned_stack_id = 'e9e9e9e9-0000-4000-8000-000000000051' where id = 'e9e9e9e9-0000-4000-8000-0000000000a1';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9e9e9e9-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
select public.pin_stack('e9e9e9e9-0000-4000-8000-000000000051');
reset role;

-- The orders and stored history, as the app reads them.
create temp table v9_snap (at text, what text, val text);
create or replace function pg_temp.snap(p_at text) returns void language plpgsql as $$
begin
  insert into v9_snap
  select p_at, 'for you', string_agg(right(id::text, 2), ',' order by feed_at desc, id desc)
    from public.stacks where author_id = 'e9e9e9e9-0000-4000-8000-0000000000a1' and status = 'published';
  insert into v9_snap
  -- The profile's order since P5a: pins first, then newest first by first-published date, then id.
  select p_at, 'profile', string_agg(right(s.id::text, 2), ',' order by coalesce(p.position, 4), s.published_at desc, s.id desc)
    from public.stacks s left join public.profile_pins p on p.stack_id = s.id
   where s.author_id = 'e9e9e9e9-0000-4000-8000-0000000000a1' and s.status = 'published';
  insert into v9_snap
  select p_at, 'history', string_agg(right(id::text, 2) || ':' || coalesce(shared_at::text, '-') || ':' || update_note || ':' ||
                                     feed_at::text || ':' || published_at::text || ':' || coalesce(profile_position::text, '-'), ' ' order by id)
    from public.stacks where author_id = 'e9e9e9e9-0000-4000-8000-0000000000a1';
  insert into v9_snap
  select p_at, 'featured', pinned_stack_id::text from public.profiles where id = 'e9e9e9e9-0000-4000-8000-0000000000a1';
end $$;
create or replace function pg_temp.following() returns text language sql as $$
  select string_agg(right(stack_id::text, 2) || coalesce('<' || right(reposter_id::text, 2), ''), ',' order by n)
    from public.following_feed(0, 50) with ordinality as f(stack_id, activity_at, reposter_id, note, n);
$$;
grant all on v9_snap to authenticated;

select pg_temp.snap('before');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9e9e9e9-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
insert into v9_snap select 'before', 'following', pg_temp.following();
reset role;

-- 1. A content edit to One (published 3 days ago, the oldest).
-- 2. A settings-only edit to Three (theme, privacy stays public).
-- 3. An older app's Save & share on Two, with a note.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9e9e9e9-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
select public.publish_stack_edit('e9e9e9e9-0000-4000-8000-000000000051',
  (select edited_at from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000051'), 'One, edited', 'New words',
  '[{"label":"","lines":[{"text":"First","link":null,"format":"num"},{"text":"Second","link":null,"format":"num"}]}]',
  'public', (select theme_emoji from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000051'),
  (select theme_color from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000051'), false, null, null, gen_random_uuid());
select public.publish_stack_edit('e9e9e9e9-0000-4000-8000-000000000053',
  (select edited_at from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000053'), 'Three', '',
  (select sections from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000053'),
  'public', '🎨', 'oklch(86% 0.13 85)', true, 'Mexico City', array['Food & Drink'], gen_random_uuid());
select public.apply_stack_edit('e9e9e9e9-0000-4000-8000-000000000052', 'Two, shared', '',
  '[{"label":"","lines":[{"text":"First","link":null,"format":"num"}]}]', true, 'New note');
reset role;

select pg_temp.snap('after');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9e9e9e9-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
insert into v9_snap select 'after', 'following', pg_temp.following();
reset role;

-- The edits went through (so the orders below were tested against real writes).
do $$ begin
  if (select title from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000051') <> 'One, edited'
     or (select theme_emoji from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000053') is distinct from '🎨'
     or (select title from public.stacks where id = 'e9e9e9e9-0000-4000-8000-000000000052') <> 'Two, shared' then
    raise exception 'V9-3 setup: an edit was not saved';
  end if;
end $$;

-- The expected orders, from the history alone: For you is Three, One, then Two (shared 8 days ago, still after its
-- publish date). Following has C's repost of One first. The profile puts Two (no position) first, then Three and One
-- by hand.
do $$
declare r record;
begin
  for r in select b.what, b.val as before, a.val as after
             from v9_snap b join v9_snap a on a.what = b.what and a.at = 'after' where b.at = 'before' loop
    raise notice 'V9-3 % before: %', r.what, r.before;
    if r.after is distinct from r.before then
      raise exception 'V9-3 failed: % changed from % to %', r.what, r.before, r.after;
    end if;
  end loop;
  if (select val from v9_snap where at = 'before' and what = 'for you') <> '53,51,52'
     or (select val from v9_snap where at = 'before' and what = 'following') <> '51<c1,53,52'
     or (select val from v9_snap where at = 'before' and what = 'profile') <> '51,53,52'
     or (select val from v9_snap where at = 'before' and what = 'featured') <> 'e9e9e9e9-0000-4000-8000-000000000051' then
    raise exception 'V9-3 setup: unexpected starting order %', (select string_agg(what || '=' || val, '; ') from v9_snap where at = 'before');
  end if;
  if (select count(*) from v9_snap where at = 'after') <> 5 then
    raise exception 'V9-3: missing snapshot';
  end if;
end $$;

select 'V9-3 ok: For you, Following (with a repost), the profile (manual order, featured) and the stored share history are unchanged after a content edit, a settings-only edit and an older app''s Save & share' as result;

rollback;
