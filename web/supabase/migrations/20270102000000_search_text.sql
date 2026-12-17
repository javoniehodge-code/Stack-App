-- Explore search, step 1b: prepared search text (follows 20270101000000_search_relevance.sql; Javonie, Dec 17).
-- Measured on a local copy with 5,000 public Stacks / 52,000 picks, about half of every search went into reading and
-- normalizing every Stack's picks again, and most of the rest into building each candidate pick's "word view".
-- Both now happen once, when a Stack's content changes, into private.stack_search; search_stacks only reads them.
--
-- What is stored (one row per Stack, every status): the normalized texts and their word views
-- (private.search_norm / private.search_words), exactly as 20270101000000 computed them during each search:
-- the title; everything else at Stack level (description, location, categories, section headings, old stack_tags rows);
-- and per pick, aligned arrays of the heading and of the note + tags. all_t joins them for the first-pass filter.
-- What is NOT stored, so it takes effect at once without any sync: visibility, status, hidden_at, blocks (read from
-- public.stacks and is_blocked_with as before), and the creator's name and @handle (read from profiles per search).
--
-- Sync: triggers refresh a Stack's row in the same transaction as any insert, or any update of title, description,
-- location, categories or sections, and on stack_tags changes; the row goes with the Stack (on delete cascade).
-- Backfill: every existing Stack, below. Ranking and results are unchanged (same tests).
-- Rollback: web/supabase/rollback/20270102000000_search_text.down.sql.

begin;

create table if not exists private.stack_search (
  stack_id uuid primary key references public.stacks (id) on delete cascade,
  title_t  text   not null,
  title_w  text   not null,
  other_t  text   not null,
  other_w  text   not null,
  heads    text[] not null,
  heads_w  text[] not null,
  rests    text[] not null,
  rests_w  text[] not null,
  all_t    text   not null
);
revoke all on table private.stack_search from public, anon, authenticated;

-- (Re)computes one Stack's row. The expressions are the ones search_stacks used in 20270101000000.
create or replace function private.stack_search_refresh(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into private.stack_search as x (stack_id, title_t, title_w, other_t, other_w, heads, heads_w, rests, rests_w, all_t)
  select t.id, t.title_t, private.search_words(t.title_t), t.other_t, private.search_words(t.other_t),
         t.heads, array(select private.search_words(h) from unnest(t.heads) with ordinality u(h, i) order by i),
         t.rests, array(select private.search_words(r) from unnest(t.rests) with ordinality u(r, i) order by i),
         concat_ws(' | ', t.title_t, t.other_t, array_to_string(t.heads, ' | '), array_to_string(t.rests, ' | '))
    from (
      select s.id,
             private.search_norm(s.title) as title_t,
             private.search_norm(concat_ws(' | ',
               s.description,
               s.location,
               array_to_string(s.categories, ' | '),
               (select string_agg(sec->>'label', ' | ')
                  from jsonb_array_elements(case when jsonb_typeof(s.sections) = 'array' then s.sections else '[]' end) sec
                 where jsonb_typeof(sec) = 'object'),
               (select string_agg(st.tag, ' | ') from stack_tags st where st.stack_id = s.id))) as other_t,
             coalesce(pk.heads, '{}') as heads,
             coalesce(pk.rests, '{}') as rests
        from stacks s
        cross join lateral (
          select array_agg(private.search_norm(li.l->>'text') order by si.ord, li.ord) as heads,
                 array_agg(private.search_norm(concat_ws(' | ', li.l->>'note',
                   (select string_agg(tg, ' | ')
                      from jsonb_array_elements_text(
                             case when jsonb_typeof(li.l->'tags') = 'array' then li.l->'tags' else '[]' end) tg)))
                           order by si.ord, li.ord) as rests
            from jsonb_array_elements(case when jsonb_typeof(s.sections) = 'array' then s.sections else '[]' end)
                   with ordinality si(sec, ord)
            cross join lateral jsonb_array_elements(
                case when jsonb_typeof(si.sec) = 'object' and jsonb_typeof(si.sec->'lines') = 'array'
                     then si.sec->'lines' else '[]' end) with ordinality li(l, ord)
           where jsonb_typeof(li.l) = 'object') pk
       where s.id = p_id
    ) t
  on conflict (stack_id) do update
    set title_t = excluded.title_t, title_w = excluded.title_w, other_t = excluded.other_t, other_w = excluded.other_w,
        heads = excluded.heads, heads_w = excluded.heads_w, rests = excluded.rests, rests_w = excluded.rests_w,
        all_t = excluded.all_t;
$$;
revoke all on function private.stack_search_refresh(uuid) from public, anon, authenticated;

create or replace function private.stacks_search_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform private.stack_search_refresh(new.id);
  return null;
end $$;
revoke all on function private.stacks_search_sync() from public, anon, authenticated;

drop trigger if exists stacks_search_sync on public.stacks;
create trigger stacks_search_sync
  after insert or update of title, description, location, categories, sections on public.stacks
  for each row execute function private.stacks_search_sync();

create or replace function private.stack_tags_search_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.stack_search_refresh(old.stack_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform private.stack_search_refresh(new.stack_id);
  end if;
  return null;
end $$;
revoke all on function private.stack_tags_search_sync() from public, anon, authenticated;

drop trigger if exists stack_tags_search_sync on public.stack_tags;
create trigger stack_tags_search_sync
  after insert or update or delete on public.stack_tags
  for each row execute function private.stack_tags_search_sync();

-- Backfill every existing Stack.
select count(private.stack_search_refresh(s.id)::text) as backfilled from public.stacks s;

-- Same rules, ranking and return shape as 20270101000000; the Stack texts now come from private.stack_search.
create or replace function public.search_stacks(q text)
returns setof public.stacks
language sql
stable
security definer
set search_path = public
as $$
  with words as (
    select w, pg_catalog.btrim(private.search_words(w)) as ww
      from (select distinct w
              from unnest(string_to_array(private.search_norm(left(coalesce(q, ''), 100)), ' ')) w
             where w <> '') d
     limit 10
  ),
  -- Eligible Stacks (the same rules as before) whose texts contain every word, literally: a cheap first pass, so only
  -- these are scored. The creator's name and @handle are read live from profiles.
  cand as materialized (
    select s.id, s.likes_count, s.published_at, x.*, a.author_t
      from stacks s
      join private.stack_search x on x.stack_id = s.id
      -- Creators, each checked once (not once per Stack) with the same is_blocked_with rule as before.
      join (select p.id, private.search_norm(p.name || ' @' || p.handle) as author_t
              from profiles p
             where not is_blocked_with(p.id)) a on a.id = s.author_id
     where s.status = 'published'
       and s.visibility = 'public'
       and s.hidden_at is null
       and exists (select 1 from words)
       and not exists (select 1 from words w where strpos(x.all_t || ' | ' || a.author_t, w.w) = 0)
  )
  select s.*
    from cand c
    join stacks s on s.id = c.id
    cross join lateral (select private.search_words(c.author_t) as author_w) aw
    -- Per word: how strongly it matches the title, and its best match anywhere (raw and weighted by field:
    -- title 4, pick heading 3, pick note/tags 2, creator 2, anything else 1). Then whether one pick has every word.
    cross join lateral (
      select bool_and(x.best_s >= 1) as all_found,
             bool_and(x.title_s >= 2) as title_strong,
             bool_and(x.best_s >= 2) as all_strong,
             sum(x.best_w) as score
        from (select ts.title_s,
                     greatest(ts.title_s, ts.author_s, ts.other_s, coalesce(pw.raw, 0)) as best_s,
                     greatest(ts.title_s * 4, coalesce(pw.weighted, 0), ts.author_s * 2, ts.other_s) as best_w
                from words w
                cross join lateral (
                  select private.search_strength(c.title_t, c.title_w, w.w, w.ww) as title_s,
                         private.search_strength(c.author_t, aw.author_w, w.w, w.ww) as author_s,
                         private.search_strength(c.other_t, c.other_w, w.w, w.ww) as other_s) ts
                cross join lateral (
                  select max(greatest(h, r)) as raw, max(greatest(h * 3, r * 2)) as weighted
                    from (select private.search_strength(c.heads[i], c.heads_w[i], w.w, w.ww) as h,
                                 private.search_strength(c.rests[i], c.rests_w[i], w.w, w.ww) as r
                            from generate_subscripts(c.heads, 1) i) y) pw) x
    ) sc
    cross join lateral (
      select exists (
        select 1 from generate_subscripts(c.heads, 1) i
         where not exists (
           select 1 from words w
            where greatest(private.search_strength(c.heads[i], c.heads_w[i], w.w, w.ww),
                           private.search_strength(c.rests[i], c.rests_w[i], w.w, w.ww)) < 2)) as one_pick
    ) op
   where sc.all_found
   order by
     case
       when c.title_t = private.search_norm(left(coalesce(q, ''), 100)) then 0
       when sc.title_strong or op.one_pick then 1
       when sc.all_strong then 2
       else 3
     end,
     sc.score desc,
     c.likes_count desc,
     c.published_at desc,
     c.id
   limit 50;
$$;

commit;
