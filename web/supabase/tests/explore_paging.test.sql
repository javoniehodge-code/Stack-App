-- Regression tests for 20270105000000_explore_paging.sql (Load more on Explore search and categories). Run only on a
-- disposable test database that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/explore_paging.test.sql
-- Ranking is covered by search_relevance.test.sql and search_text.test.sql, which pass unchanged on top of this.

begin;

insert into auth.users (id, email) values ('5eb00000-0000-4000-8000-0000000000a1', 'paging@stack.test');
insert into public.profiles (id, handle, name) values ('5eb00000-0000-4000-8000-0000000000a1', 'pagingauthor', 'Paging Author')
on conflict (id) do update set handle = excluded.handle, name = excluded.name;

-- 73 public Stacks that all match "glimmerwick" and sit in Music, in large ties: likes 0-2, five publish times.
-- Plus one private, one hidden and one draft that must never show.
insert into public.stacks (id, author_id, title, sections, status, visibility, categories, likes_count, published_at)
select ('5eb00000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, '5eb00000-0000-4000-8000-0000000000a1',
       'Glimmerwick ' || n, '[{"label":null,"lines":[{"text":"A pick","format":"num","link":null}]}]', 'draft', 'public',
       array['Music'], n % 3, timestamptz '2026-12-01' + (n % 5) * interval '1 hour'
  from generate_series(1, 76) n;
update public.stacks set status = 'published' where author_id = '5eb00000-0000-4000-8000-0000000000a1' and title <> 'Glimmerwick 76';
update public.stacks set visibility = 'private' where title = 'Glimmerwick 74';
update public.stacks set hidden_at = now() where title = 'Glimmerwick 75';

-- Reads a whole list in batches of `size` (asking one more, as the app does) and returns the ids in order.
create function pg_temp.batched(fn text, arg text, size int) returns uuid[] language plpgsql as $$
declare
  got uuid[] := '{}';
  page uuid[];
  calls int := 0;
begin
  loop
    execute format('select coalesce(array_agg(id), ''{}'') from (select id from public.%I($1, $2, $3)) x', fn)
      into page using arg, coalesce(array_length(got, 1), 0), size + 1;
    calls := calls + 1;
    assert calls < 50, 'stops';
    got := got || page[1:size];
    exit when coalesce(array_length(page, 1), 0) <= size;
  end loop;
  return got;
end $$;

do $$
declare
  whole uuid[];
  b7 uuid[];
  b20 uuid[];
  fn text;
  arg text;
begin
  perform set_config('request.jwt.claims', '', true);
  for fn, arg in select * from (values ('search_stacks', 'glimmerwick'), ('category_stacks', 'Music')) v(f, a) loop
    -- The reference order: two calls of 50 (the most per call).
    execute format('select array_agg(id) from (select id from public.%1$I($1, 0, 50) union all select id from public.%1$I($1, 50, 50)) x', fn)
      into whole using arg;
    b7 := pg_temp.batched(fn, arg, 7);
    b20 := pg_temp.batched(fn, arg, 20);
    assert b7 = b20 and b20 = whole, format('%s: same order in any batch size', fn);
    assert (select count(distinct x) from unnest(b20) x) = array_length(b20, 1), format('%s: none repeated', fn);
    assert not exists (select 1 from public.stacks s
                        where s.author_id = '5eb00000-0000-4000-8000-0000000000a1' and s.status = 'published'
                          and s.visibility = 'public' and s.hidden_at is null and not s.id = any (b20)),
      format('%s: none skipped', fn);
    assert not exists (select 1 from public.stacks s where s.id = any (b20) and (s.visibility <> 'public' or s.hidden_at is not null or s.status <> 'published')),
      format('%s: still only public, unhidden, published', fn);
  end loop;

  -- 73 in each list; a batch is at most 50; past the end is empty; the one-argument call still gives the first 50.
  assert array_length(pg_temp.batched('category_stacks', 'Music', 20), 1) >= 73, 'category: all 73';
  assert (select count(*) from public.category_stacks('Music', 0, 500)) = 50, 'at most 50 per call';
  assert (select count(*) from public.search_stacks('glimmerwick', 0, 500)) = 50, 'search: at most 50 per call';
  assert (select count(*) from public.category_stacks('Music', 10000, 20)) = 0, 'past the end: none';
  assert (select array_agg(id) from public.search_stacks('glimmerwick')) = (select array_agg(id) from public.search_stacks('glimmerwick', 0, 50)),
    'one-argument call = first batch of 50';
  assert (select count(*) from public.search_stacks('glimmerwick', -5, 0)) = 1, 'odd offset/limit are clamped';

  -- Category order: likes, then newest, then id (ties keep one order).
  assert (select bool_and(ok) from (
            select (t.likes_count, t.published_at, t.id) <= lag((t.likes_count, t.published_at, t.id)) over (order by t.ordinality) as ok
              from public.category_stacks('Music', 0, 50) with ordinality t) x where ok is not null),
    'category order';
end $$;

rollback;
