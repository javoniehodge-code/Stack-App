-- Explore paging (Javonie, Dec 21): search and category results come one batch at a time, for Load more.
-- search_stacks and category_stacks take p_offset and p_limit (defaults 0 and 50, the most per call), applied after
-- the same ordering as before. Matching, ranking and visibility are unchanged. Search already ended its order with
-- the Stack's id. Category now orders by id last too (likes, then newest, then id), so Stacks that tie keep one order
-- from batch to batch: none repeated or skipped.
-- The old one-argument versions are dropped. A call with only q or cat still works through the defaults, so the app
-- before this change keeps working. The app falls back to that call (first 50, no Load more) until this is applied.
-- Rollback: web/supabase/rollback/20270105000000_explore_paging.down.sql.

begin;

drop function if exists public.search_stacks(text);
drop function if exists public.category_stacks(text);

create function public.search_stacks(q text, p_offset int default 0, p_limit int default 50)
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
  offset greatest(coalesce(p_offset, 0), 0)
   limit least(greatest(coalesce(p_limit, 50), 1), 50);
$$;

create function public.category_stacks(cat text, p_offset int default 0, p_limit int default 50)
returns setof public.stacks
language sql
stable
security definer
set search_path = public
as $$
  select s.*
    from stacks s
   where s.status = 'published'
     and s.visibility = 'public'
     and s.hidden_at is null
     and not is_blocked_with(s.author_id)
     and s.categories @> array[cat]
   order by s.likes_count desc, s.published_at desc, s.id desc
  offset greatest(coalesce(p_offset, 0), 0)
   limit least(greatest(coalesce(p_limit, 50), 1), 50);
$$;

commit;
