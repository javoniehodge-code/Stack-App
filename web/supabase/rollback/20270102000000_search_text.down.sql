-- Rollback for 20270102000000_search_text.sql. Run by hand, then mark the migration reverted:
--   supabase migration repair --status reverted 20270102000000
-- Puts back search_stacks as 20270101000000_search_relevance.sql left it (computing the texts on every search), then
-- drops the triggers, their functions and private.stack_search.

begin;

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
  -- these are scored. MATERIALIZED keeps the scoring below from running on Stacks this pass drops.
  cand as materialized (
  select s.id, s.likes_count, s.published_at, t.*
    from stacks s
    join profiles p on p.id = s.author_id
    -- The Stack's texts, normalized once: title, creator, everything else at Stack level, and each pick's heading and
    -- its note + tags (two arrays, one entry per pick).
    cross join lateral (
      select private.search_norm(s.title) as title_t,
             private.search_norm(p.name || ' @' || p.handle) as author_t,
             private.search_norm(concat_ws(' | ',
               s.description,
               s.location,
               array_to_string(s.categories, ' | '),
               (select string_agg(sec->>'label', ' | ')
                  from jsonb_array_elements(case when jsonb_typeof(s.sections) = 'array' then s.sections else '[]' end) sec
                 where jsonb_typeof(sec) = 'object'),
               (select string_agg(t.tag, ' | ') from stack_tags t where t.stack_id = s.id))) as other_t,
             coalesce(pk.heads, '{}') as heads,
             coalesce(pk.rests, '{}') as rests
        from (select array_agg(private.search_norm(li.l->>'text') order by si.ord, li.ord) as heads,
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
    ) t
   where s.status = 'published'
     and s.visibility = 'public'
     and s.hidden_at is null
     and not is_blocked_with(s.author_id)
     and exists (select 1 from words)
     and not exists (
       select 1 from words w
        where strpos(concat_ws(' | ', t.title_t, t.author_t, t.other_t,
                               array_to_string(t.heads, ' | '), array_to_string(t.rests, ' | ')), w.w) = 0)
  )
  select s.*
    from cand c
    join stacks s on s.id = c.id
    -- The same texts in their word view (see private.search_words), for whole-word and word-start checks.
    cross join lateral (
      select private.search_words(c.title_t) as title_w,
             private.search_words(c.author_t) as author_w,
             private.search_words(c.other_t) as other_w,
             array(select private.search_words(h) from unnest(c.heads) with ordinality u(h, i) order by i) as heads_w,
             array(select private.search_words(r) from unnest(c.rests) with ordinality u(r, i) order by i) as rests_w
    ) tw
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
                  select private.search_strength(c.title_t, tw.title_w, w.w, w.ww) as title_s,
                         private.search_strength(c.author_t, tw.author_w, w.w, w.ww) as author_s,
                         private.search_strength(c.other_t, tw.other_w, w.w, w.ww) as other_s) ts
                cross join lateral (
                  select max(greatest(h, r)) as raw, max(greatest(h * 3, r * 2)) as weighted
                    from (select private.search_strength(c.heads[i], tw.heads_w[i], w.w, w.ww) as h,
                                 private.search_strength(c.rests[i], tw.rests_w[i], w.w, w.ww) as r
                            from generate_subscripts(c.heads, 1) i) y) pw) x
    ) sc
    cross join lateral (
      select exists (
        select 1 from generate_subscripts(c.heads, 1) i
         where not exists (
           select 1 from words w
            where greatest(private.search_strength(c.heads[i], tw.heads_w[i], w.w, w.ww),
                           private.search_strength(c.rests[i], tw.rests_w[i], w.w, w.ww)) < 2)) as one_pick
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

drop trigger if exists stacks_search_sync on public.stacks;
drop trigger if exists stack_tags_search_sync on public.stack_tags;
drop function if exists private.stacks_search_sync();
drop function if exists private.stack_tags_search_sync();
drop function if exists private.stack_search_refresh(uuid);
drop table if exists private.stack_search;

commit;
