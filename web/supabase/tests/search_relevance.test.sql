-- Regression tests for 20270101000000_search_relevance.sql (Explore search: words, picks, relevance before likes).
-- Run only on a disposable test database that has it applied (never on live). Everything runs in one transaction and
-- is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/search_relevance.test.sql
--
-- The audit cases (Dec 17) use copies of the real production Stacks they were observed on. Assertions only look at the
-- Stacks this file makes (pg_temp.top). Use a database without many other public Stacks: search returns only the top
-- 50, so thousands of other Stacks that start a word with "co" would crowd this file's ones out of that check.

begin;

insert into auth.users (id, email) values
  ('5ea00000-0000-4000-8000-0000000000a1', 'srch.app@stack.test'),
  ('5ea00000-0000-4000-8000-0000000000a2', 'srch.examples@stack.test'),
  ('5ea00000-0000-4000-8000-0000000000a3', 'srch.kass@stack.test'),
  ('5ea00000-0000-4000-8000-0000000000a4', 'srch.blocked@stack.test'),
  ('5ea00000-0000-4000-8000-0000000000a5', 'srch.viewer@stack.test');
insert into public.profiles (id, handle, name) values
  ('5ea00000-0000-4000-8000-0000000000a1', 'srchapp', 'Memri Space'),
  ('5ea00000-0000-4000-8000-0000000000a2', 'examples', 'Examples'),
  ('5ea00000-0000-4000-8000-0000000000a3', 'srchkass', 'Kass'),
  ('5ea00000-0000-4000-8000-0000000000a4', 'srchblocked', 'Blocked Person'),
  ('5ea00000-0000-4000-8000-0000000000a5', 'srchviewer', 'Viewer')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;

-- One Stack: picks are [heading, tags] pairs in one section (label optional).
create function pg_temp.mk(n int, author int, title text, picks jsonb, likes int default 0, pub date default '2026-12-01',
                           descr text default null, label text default null, vis text default 'public',
                           cats text[] default '{}') returns void language sql as $$
  insert into public.stacks (id, author_id, title, description, sections, status, visibility, categories, likes_count,
                             published_at)
  values (('5ea00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          ('5ea00000-0000-4000-8000-0000000000a' || author)::uuid, title, descr,
          jsonb_build_array(jsonb_build_object('label', label, 'lines',
            (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'text', p->>0, 'note', '', 'format', 'num',
                                                 'link', null, 'tags', coalesce(p->1, '[]'::jsonb)))
               from jsonb_array_elements(picks) p))),
          'published', vis, cats, likes, pub::timestamptz)
$$;

-- Titles of this file's Stacks in the order search_stacks returns them.
create function pg_temp.top(q text) returns text[] language sql as $$
  select coalesce(array_agg(s.title order by s.o), '{}')
    from (select r.title, row_number() over () as o, r.id from public.search_stacks(q) r) s
   where s.id::text like '5ea00000-0000-4000-8000-%'
$$;
grant execute on function pg_temp.top(text) to anon, authenticated;
create function pg_temp.as_user(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when uid is null then '' else json_build_object('sub', uid, 'role', 'authenticated')::text end, true) $$;

-- Copies of the production Stacks from the audit.
\o /dev/null
select pg_temp.mk(1, 1, 'Where I’d Get My Next Coffee Table Book', '[["Twelve Books - Art, design, fashion and film books"]]', 0, '2026-12-01', null, null, 'public', '{"Art & Design"}');
select pg_temp.mk(2, 2, '6 Resources I Recommend to Any Aspiring Artist', '[["Schoolism", ["Beginner"]], ["Concept Design Academy"]]', 0, '2026-12-12');
select pg_temp.mk(3, 2, '12 Albums I Recommend Listening to on Rainy Days', '[["Opus (2024) - Ryuichi Sakamoto"], ["The Miseducation of Lauryn Hill (1998) - Lauryn Hill"]]', 0, '2026-12-12');
select pg_temp.mk(4, 1, '5 Albums I Recommend Listening to on Rainy Days', '[["21 (2011) - Adele"], ["The Miseducation of Lauryn Hill (1998) - Lauryn Hill"]]', 0, '2026-12-13', 'Inspired by @examples');
select pg_temp.mk(5, 1, 'Top NFL Games - Week 14', '[["Chiefs vs Bengals"], ["Rams vs 49ers"]]', 1, '2026-12-03', 'Our favorites for the upcoming week', 'Sunday');
select pg_temp.mk(6, 2, 'Where to Go When Flights Are Cheap (July Edition)', '[["🇵🇷 Puerto Rico $150-$350", ["Solo-friendly"]], ["🇯🇲 Jamaica $250-$450"]]', 0, '2026-12-12');
select pg_temp.mk(7, 2, 'Mental Models', '[["Seek leverage"], ["Compounding - the 8th wonder of the world"]]', 0, '2026-12-07');
select pg_temp.mk(8, 3, 'Reading to rebuild and rebrand', '[["The Alchemist — Paulo Coelho", ["Great on audio"]]]', 1, '2026-12-10');
-- A more liked Stack where "Puerto Rico" and Solo-friendly are on different picks.
select pg_temp.mk(9, 1, 'Caribbean weekends', '[["Old San Juan, Puerto Rico"], ["Hostel in Kingston", ["Solo-friendly"]]]', 40, '2026-12-14');
-- The Kid-friendly café against a popular Stack with coffee and a kid-friendly playground on separate picks.
select pg_temp.mk(10, 3, 'Morning spots', '[["Blue Bottle Coffee", ["Kid-friendly"]], ["Bagel Hole"]]', 0, '2026-11-20');
select pg_temp.mk(11, 1, 'Weekend in the park', '[["Joe’s Coffee"], ["Central Park Playground", ["Kid-friendly"]]]', 50, '2026-12-15');
-- Literal punctuation.
select pg_temp.mk(12, 3, '100% Pure_Juice (cold-pressed)', '[["Juice bar"]]', 0, '2026-11-01');
-- Hidden from search: unlisted, private, by a blocked author, hidden by moderation, a draft.
select pg_temp.mk(20, 1, 'Unlisted Lauryn Hill', '[["Lauryn Hill"]]', 0, '2026-12-16', null, null, 'unlisted');
select pg_temp.mk(21, 1, 'Private Lauryn Hill', '[["Lauryn Hill"]]', 0, '2026-12-16', null, null, 'private');
select pg_temp.mk(22, 4, 'Blocked Lauryn Hill', '[["Lauryn Hill"]]', 0, '2026-12-16');
select pg_temp.mk(23, 1, 'Moderated Lauryn Hill', '[["Lauryn Hill"]]', 0, '2026-12-16');
insert into public.stacks (id, author_id, title, sections, status)
values ('5ea00000-0000-4000-8000-000000000024', '5ea00000-0000-4000-8000-0000000000a1', 'Draft Lauryn Hill',
        '[{"label":null,"lines":[{"text":"Lauryn Hill","format":"num"}]}]', 'draft');
\o
set local session_replication_role = replica;  -- hidden_at is normally set only by the moderation tools
update public.stacks set hidden_at = now() where id = '5ea00000-0000-4000-8000-000000000023';
set local session_replication_role = origin;
insert into public.blocks (blocker_id, blocked_id) values
  ('5ea00000-0000-4000-8000-0000000000a5', '5ea00000-0000-4000-8000-0000000000a4');

do $$
declare
  r text[];
begin
  -- As the viewer who blocked an author, so the blocked author's Lauryn Hill Stack stays out of these cases.
  perform pg_temp.as_user('5ea00000-0000-4000-8000-0000000000a5');
  -- 1. lauryn hill: found inside picks; both Albums Stacks, the newer first (same tier, score and likes).
  r := pg_temp.top('lauryn hill');
  assert r[1:2] = array['5 Albums I Recommend Listening to on Rainy Days', '12 Albums I Recommend Listening to on Rainy Days'],
    format('lauryn hill: %s', r);

  -- 2. nfl week 14: the words are matched separately.
  r := pg_temp.top('nfl week 14');
  assert r = array['Top NFL Games - Week 14'], format('nfl week 14: %s', r);
  assert pg_temp.top('NFL  Week-14') = r, 'case, extra spaces and hyphens do not matter';

  -- 3. co: a title word that starts with "co" beats "co" inside "Recommend", and beats picks; inside-word-only last.
  r := pg_temp.top('co');
  assert r[1] = 'Where I’d Get My Next Coffee Table Book', format('co: %s', r);
  assert array_position(r, 'Mental Models') < array_position(r, '5 Albums I Recommend Listening to on Rainy Days'),
    format('co: a pick word start beats an incidental title match: %s', r);
  assert array_position(r, '6 Resources I Recommend to Any Aspiring Artist') < array_position(r, '12 Albums I Recommend Listening to on Rainy Days'),
    format('co: Concept Design Academy beats Recommend: %s', r);

  -- 4. puerto rico solo-friendly: one pick with the heading and the tag beats a more liked Stack where they are split.
  r := pg_temp.top('puerto rico solo-friendly');
  assert r = array['Where to Go When Flights Are Cheap (July Edition)', 'Caribbean weekends'], format('puerto rico solo-friendly: %s', r);

  -- 5. @examples: the creator's Stacks, then the Stack that only mentions them in its description.
  r := pg_temp.top('@examples');
  assert cardinality(r) = 5 and r[5] = '5 Albums I Recommend Listening to on Rainy Days', format('@examples: %s', r);
  assert pg_temp.top('examples') @> r[1:4], 'without the @ too';

  -- The focused test: the Kid-friendly café first, though the other Stack has 50 likes.
  r := pg_temp.top('kid-friendly coffee');
  assert r = array['Morning spots', 'Weekend in the park'], format('kid-friendly coffee: %s', r);
  assert pg_temp.top('kid friendly coffee') = r and pg_temp.top('COFFEE kid-friendly') = r, 'spelling and word order';

  -- Every word must be found.
  assert pg_temp.top('lauryn beyonce') = '{}', 'all words required';
  assert pg_temp.top('') = '{}' and pg_temp.top('   ') = '{}' and pg_temp.top(null) = '{}', 'empty query';

  -- Punctuation is literal: no wildcards, no regex errors.
  assert pg_temp.top('%') = array['100% Pure_Juice (cold-pressed)'], format('%%: %s', pg_temp.top('%'));
  assert pg_temp.top('_') = array['100% Pure_Juice (cold-pressed)'], '_ is literal';
  assert pg_temp.top('(cold') = array['100% Pure_Juice (cold-pressed)'], '( is literal';
  assert pg_temp.top('cold-pressed') = array['100% Pure_Juice (cold-pressed)'], 'hyphen as space, both sides';
  assert pg_temp.top('.*') = '{}' and pg_temp.top('[') = '{}' and pg_temp.top('\') = '{}', 'regex characters are literal';

  -- Each Stack once, however many picks match.
  assert (select count(*) = count(distinct id) from public.search_stacks('a')), 'each Stack once';
  perform pg_temp.as_user(null);
end $$;

-- Visibility and blocking: signed out, then as the viewer who blocked an author.
do $$
declare
  r text[];
begin
  r := pg_temp.top('lauryn hill');
  assert r = array['Blocked Lauryn Hill', '5 Albums I Recommend Listening to on Rainy Days', '12 Albums I Recommend Listening to on Rainy Days'],
    format('signed out: only public, published, not hidden: %s', r);
  perform pg_temp.as_user('5ea00000-0000-4000-8000-0000000000a5');
  r := pg_temp.top('lauryn hill');
  assert not ('Blocked Lauryn Hill' = any (r)), format('blocked author left out: %s', r);
  perform pg_temp.as_user(null);
end $$;

-- The limit comes after ranking: 60 popular Stacks that match only inside a word don't push out a new exact title.
\o /dev/null
select pg_temp.mk(100 + i, 1, 'Recommend list ' || i, '[["Filler"]]', 100, '2026-12-16') from generate_series(1, 60) i;
select pg_temp.mk(13, 3, 'Cobalt', '[["Blue"]]', 0, '2026-10-01');
\o
do $$
declare
  r text[];
begin
  assert (select count(*) from public.search_stacks('co')) = 50, 'at most 50';
  r := pg_temp.top('co');
  assert 'Cobalt' = any (r[1:5]), format('co with 60 popular loose matches: %s', r[1:8]);
end $$;

select 'search_relevance tests passed';
rollback;
