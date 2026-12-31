-- Public and private lists (profile tabs pack, Javonie Dec 31):
--
-- * A list is Public or Private, chosen by its owner. Public lists show in the Lists tab of the owner's profile, with
--   their progress ("4 left · 6 done", which items are checked off); private ones don't, and nothing hints at them.
--   Either way a list is never in the feed, and its link keeps working as it does today (bucket_page lets anyone with
--   the address open it; that's unchanged), so sharing a link doesn't make a list public.
-- * Every list starts private, including all existing ones: 20261222000000_buckets_private already made them private
--   and kept them so with the buckets_always_private trigger, which this removes. No list changes here.
-- * "Invite Only" ('unlisted') is gone for lists: only 'public' and 'private' are allowed (none was unlisted in prod).
-- * Visitors read public lists only through bucket_tiles (already public-only for anyone but the owner, and none between
--   people who block each other) and bucket_page (read-only; items stay owner-only in their table).
-- * Select on the profile: set_buckets_visibility and delete_buckets change several of your lists at once, and
--   set_stacks_visibility several of your published Stacks (Make public / Make private). All or nothing, owner only.
--
-- Rollback: supabase/rollbacks/20270126000000_lists_public.down.sql

begin;

drop trigger if exists buckets_always_private on public.buckets;
drop function if exists private.bucket_always_private();

update public.buckets set visibility = 'private' where visibility not in ('public', 'private');
alter table public.buckets drop constraint if exists buckets_visibility;
alter table public.buckets add constraint buckets_visibility check (visibility in ('public', 'private'));
alter table public.buckets alter column visibility set default 'private';

create or replace function private.bucket_fields(p_name text, p_emoji text, p_color text, p_visibility text)
returns text language plpgsql immutable set search_path = '' as $$
declare v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 40 then
    raise exception 'a bucket needs a name of 1 to 40 characters' using errcode = '22023';
  end if;
  if p_emoji is null or not (p_emoji = any (public.theme_emojis())) then
    raise exception 'a bucket needs one of the theme emoji' using errcode = '22023';
  end if;
  if p_color is null or not (p_color = any (public.theme_colors())) then
    raise exception 'a bucket needs one of the theme colours' using errcode = '22023';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'private') then
    raise exception 'who can see it is public or private' using errcode = '22023';
  end if;
  return v_name;
end $$;

-- Make public / Make private for several of your lists. Every id must be one of your lists, or nothing changes.
create or replace function public.set_buckets_visibility(p_ids uuid[], p_visibility text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  ids uuid[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null);
  n   int;
begin
  if p_visibility is null or p_visibility not in ('public', 'private') then
    raise exception 'who can see it is public or private' using errcode = '22023';
  end if;
  if cardinality(ids) = 0 then
    return 0;
  end if;
  perform 1 from public.buckets where id = any (ids) and owner_id = uid for update;
  if (select count(*) from public.buckets where id = any (ids) and owner_id = uid) <> cardinality(ids) then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
  update public.buckets set visibility = p_visibility, updated_at = now()
   where id = any (ids) and owner_id = uid and visibility <> p_visibility;
  get diagnostics n = row_count;
  return n;
end $$;

-- Delete several of your lists and their items (as delete_bucket does for one). All or nothing.
create or replace function public.delete_buckets(p_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  ids uuid[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null);
  n   int;
begin
  if cardinality(ids) = 0 then
    return 0;
  end if;
  perform 1 from public.buckets where id = any (ids) and owner_id = uid for update;
  if (select count(*) from public.buckets where id = any (ids) and owner_id = uid) <> cardinality(ids) then
    raise exception 'no such bucket' using errcode = 'P0002';
  end if;
  delete from public.bucket_items where owner_id = uid and bucket_id = any (ids);
  delete from public.buckets where id = any (ids) and owner_id = uid;
  get diagnostics n = row_count;
  return n;
end $$;

-- Make public / Make private for several of your published Stacks ('unlisted' too, though Select only offers public
-- and private). Every id must be one of your published Stacks, or nothing changes.
create or replace function public.set_stacks_visibility(p_ids uuid[], p_visibility text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ids uuid[] := array(select distinct x from unnest(coalesce(p_ids, '{}')) x where x is not null);
  n   int;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'invalid visibility' using errcode = '22023';
  end if;
  if cardinality(ids) = 0 then
    return 0;
  end if;
  perform 1 from public.stacks where id = any (ids) and author_id = uid for update;
  if (select count(*) from public.stacks where id = any (ids) and author_id = uid and status = 'published') <> cardinality(ids) then
    raise exception 'stack not found' using errcode = 'P0002';
  end if;
  update public.stacks set visibility = p_visibility
   where id = any (ids) and author_id = uid and visibility <> p_visibility;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.set_buckets_visibility(uuid[], text), public.delete_buckets(uuid[]),
  public.set_stacks_visibility(uuid[], text) from public, anon;
grant execute on function public.set_buckets_visibility(uuid[], text), public.delete_buckets(uuid[]),
  public.set_stacks_visibility(uuid[], text) to authenticated;

notify pgrst, 'reload schema';

commit;
