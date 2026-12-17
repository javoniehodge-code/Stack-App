-- Rollback for 20270101000000_search_relevance.sql. Run by hand, then mark the migration reverted:
--   supabase migration repair --status reverted 20270101000000
-- Puts back search_stacks as 20261231000000_reports_moderation.sql left it, and drops the three helpers.

begin;

create or replace function public.search_stacks(q text)
returns setof public.stacks
language sql
stable
security definer
set search_path = public
as $$
  select s.*
    from stacks s
    join profiles p on p.id = s.author_id
   where s.status = 'published'
     and s.visibility = 'public'
     and s.hidden_at is null
     and not is_blocked_with(s.author_id)
     and btrim(coalesce(q, '')) <> ''
     and (
       s.title ilike '%' || btrim(q) || '%'
       or s.location ilike '%' || btrim(q) || '%'
       or p.name ilike '%' || btrim(q) || '%'
       or ('@' || p.handle) ilike '%' || btrim(q) || '%'
       or exists (select 1 from unnest(s.categories) c where c ilike '%' || btrim(q) || '%')
       or exists (select 1 from stack_tags t where t.stack_id = s.id and t.tag ilike '%' || btrim(q) || '%')
     )
   order by s.likes_count desc, s.published_at desc
   limit 50;
$$;

drop function if exists private.search_strength(text, text, text, text);
drop function if exists private.search_words(text);
drop function if exists private.search_norm(text);

commit;
