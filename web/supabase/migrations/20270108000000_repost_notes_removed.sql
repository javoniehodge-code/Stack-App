-- Repost notes are gone (Javonie, Dec 23): what people write about a Stack lives only in its comments. Reposting
-- hasn't offered a note since Dec 13, but the old notes were still stored and still showed on Following feed cards.
--
-- * reposts.note is dropped, with the notes still in it.
-- * "reposted" notifications no longer carry the note, and the copies already in them are removed.
-- * following_feed() no longer returns a note column.

-- "Reposted" notifications: the Stack's title only.
create or replace function public.notify_on_repost()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  st record;
begin
  select id, author_id, title into st from stacks where id = new.stack_id and status = 'published';
  if st.id is null or st.author_id = new.user_id then
    return null;
  end if;
  insert into notifications (recipient_id, actor_id, type, stack_id, metadata)
  values (st.author_id, new.user_id, 'repost', st.id, jsonb_build_object('stack_title', st.title))
  on conflict (recipient_id, actor_id, stack_id) where type = 'repost'
  do update set metadata = excluded.metadata;
  return null;
end;
$$;

revoke execute on function public.notify_on_repost() from public, anon, authenticated;

update public.notifications set metadata = metadata - 'note' where type = 'repost' and metadata ? 'note';

-- Following feed: as before, without the note. The return type changes, so the function is dropped first.
drop function if exists public.following_feed(int, int);

create function public.following_feed(p_offset int default 0, p_limit int default 20)
returns table (stack_id uuid, activity_at timestamptz, reposter_id uuid)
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
  )
  select stack_id, activity_at, reposter_id
    from latest
   order by activity_at desc, stack_id desc
  offset greatest(p_offset, 0)
   limit least(greatest(p_limit, 1), 50);
$$;

revoke execute on function public.following_feed(int, int) from public, anon;
grant execute on function public.following_feed(int, int) to authenticated;

alter table public.reposts drop column if exists note;
