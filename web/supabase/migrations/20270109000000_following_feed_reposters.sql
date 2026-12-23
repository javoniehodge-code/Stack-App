-- Following feed repost labels (Dec 23): each entry also names the two most recent people the viewer follows who
-- reposted the Stack, and how many of them did, so the app never reads a popular Stack's whole repost list.
create index if not exists reposts_stack_created_idx on public.reposts (stack_id, created_at desc);

-- The return type changes, so the function is dropped first.
drop function if exists public.following_feed(int, int);

create function public.following_feed(p_offset int default 0, p_limit int default 20)
returns table (stack_id uuid, activity_at timestamptz, reposter_id uuid, reposter_ids uuid[], repost_count int)
language sql
stable
set search_path = public
as $$
  with fol as (
    select followee_id from follows where follower_id = auth.uid()
  ),
  events as (
    select s.id as stack_id, coalesce(s.shared_at, s.published_at) as activity_at, null::uuid as reposter_id
      from stacks s
     where s.status = 'published' and s.visibility = 'public' and s.author_id in (select followee_id from fol)
    union all
    select r.stack_id, r.created_at, r.user_id
      from reposts r
      join stacks s on s.id = r.stack_id and s.status = 'published'
     where r.user_id in (select followee_id from fol)
       and s.author_id <> auth.uid()
  ),
  latest as (
    select distinct on (stack_id) * from events order by stack_id, activity_at desc
  ),
  page as (
    select stack_id, activity_at, reposter_id
      from latest
     order by activity_at desc, stack_id desc
    offset greatest(p_offset, 0)
     limit least(greatest(p_limit, 1), 50)
  )
  select p.stack_id, p.activity_at, p.reposter_id,
         coalesce(rp.ids, '{}'), coalesce(rp.n, 0)
    from page p
    left join lateral (
      select (array_agg(r.user_id order by r.created_at desc, r.user_id))[1:2] as ids, count(*)::int as n
        from reposts r
       where r.stack_id = p.stack_id and r.user_id in (select followee_id from fol)
    ) rp on true
   order by p.activity_at desc, p.stack_id desc;
$$;

revoke execute on function public.following_feed(int, int) from public, anon;
grant execute on function public.following_feed(int, int) to authenticated;
