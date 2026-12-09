-- Replacing a profile photo safely (Task 9c follow-up, Dec 9). The app used to delete "the photo it had when Edit
-- profile opened", which could be stale (another tab already replaced it: that tab's photo stayed in storage forever),
-- and when a save's response was lost it deleted the new upload even though the save had gone through (the profile
-- then pointed at a missing file).
--
-- * set_profile_photo(request, photo) is now the only way to change profiles.photo. It changes the photo and returns
--   the path it actually replaced, the one the app may delete. Each call carries the app's id for that save; asking
--   again with the same id (after a lost response) changes nothing and answers from the record: whether it went
--   through, and what it replaced.
-- * settle_photo_save(request) gives the app a final answer for a save whose answer never came (the app keeps the
--   upload until it has one): went through (and what it replaced), or didn't, in which case the request is closed so
--   a late arrival can't apply it, and the upload may go.
-- * public.photo_saves keeps those records for 7 days, readable only through the functions.

-- 1. The record of each save: the request, whose, the new path and the one it replaced.
create table if not exists public.photo_saves (
  id         uuid primary key,
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  new_photo  text,
  old_photo  text,
  -- false: closed by settle_photo_save before it arrived; it never changed the photo.
  applied    boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.photo_saves enable row level security;
revoke all on public.photo_saves from public, anon, authenticated;
create index if not exists photo_saves_owner_created on public.photo_saves (owner_id, created_at);

-- 2. Only through the function from now on (it locks the row, so two tabs each learn what they really replaced).
revoke update (photo) on public.profiles from authenticated;

drop function if exists public.set_profile_photo(uuid, text);
create function public.set_profile_photo(p_request uuid, p_photo text)
returns table (applied boolean, replaced text, current_photo text)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid  uuid := auth.uid();
  prev text;
  done public.photo_saves;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_request is null then
    raise exception 'a request id is required' using errcode = '22023';
  end if;
  select photo into prev from profiles where id = uid for update;
  if not found then
    raise exception 'no profile' using errcode = '42501';
  end if;
  -- The same save asked again (its answer was lost): nothing changes; the answer comes from the record.
  select * into done from photo_saves where id = p_request;
  if found then
    if done.owner_id <> uid then
      raise exception 'not your request' using errcode = '42501';
    end if;
    return query select done.applied, (case when done.applied then done.old_photo end), prev;
    return;
  end if;
  -- profiles_photo_own_folder refuses a path outside the person's own folder.
  update profiles set photo = p_photo where id = uid;
  insert into photo_saves (id, owner_id, new_photo, old_photo) values (p_request, uid, p_photo, prev);
  delete from photo_saves where owner_id = uid and created_at < now() - interval '7 days';
  return query select true, (case when prev is distinct from p_photo then prev end), p_photo;
end;
$$;
revoke execute on function public.set_profile_photo(uuid, text) from public, anon;
grant execute on function public.set_profile_photo(uuid, text) to authenticated;

-- 3. A final answer for a save whose answer never came: it went through (and what it replaced), or it didn't, and
-- now never will (a late arrival finds the closed record and changes nothing).
create or replace function public.settle_photo_save(p_request uuid)
returns table (applied boolean, replaced text, current_photo text)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid  uuid := auth.uid();
  prev text;
  done public.photo_saves;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  -- The same lock as set_profile_photo, so a save arriving now waits or has already finished.
  select photo into prev from profiles where id = uid for update;
  if not found then
    raise exception 'no profile' using errcode = '42501';
  end if;
  select * into done from photo_saves where id = p_request;
  if found then
    if done.owner_id <> uid then
      raise exception 'not your request' using errcode = '42501';
    end if;
    return query select done.applied, (case when done.applied then done.old_photo end), prev;
    return;
  end if;
  insert into photo_saves (id, owner_id, applied) values (p_request, uid, false);
  return query select false, null::text, prev;
end;
$$;
revoke execute on function public.settle_photo_save(uuid) from public, anon;
grant execute on function public.settle_photo_save(uuid) to authenticated;
