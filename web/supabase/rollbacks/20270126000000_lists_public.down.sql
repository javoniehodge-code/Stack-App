-- Undoes 20270126000000_lists_public: every list is private again (any made public go back to private), kept so by
-- the buckets_always_private trigger; the bulk Select functions are removed.
begin;

drop function if exists public.set_buckets_visibility(uuid[], text);
drop function if exists public.delete_buckets(uuid[]);
drop function if exists public.set_stacks_visibility(uuid[], text);

alter table public.buckets drop constraint if exists buckets_visibility;
alter table public.buckets add constraint buckets_visibility check (visibility in ('public', 'unlisted', 'private'));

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
  if p_visibility is null or p_visibility not in ('public', 'unlisted', 'private') then
    raise exception 'who can see it is public, unlisted or private' using errcode = '22023';
  end if;
  return v_name;
end $$;

update public.buckets set visibility = 'private' where visibility <> 'private';

create or replace function private.bucket_always_private()
returns trigger
language plpgsql
as $$
begin
  new.visibility := 'private';
  return new;
end;
$$;

drop trigger if exists buckets_always_private on public.buckets;
create trigger buckets_always_private
  before insert or update of visibility on public.buckets
  for each row execute function private.bucket_always_private();

notify pgrst, 'reload schema';

commit;
