-- Profile details pack (Dec 22): two optional profile fields, shown on one line under the bio.
--   profiles.profession     what the person does, e.g. "Food writer" (1-40 characters, trimmed) or null.
--   profiles.location_name  where they are, e.g. "Mexico City, Mexico" (1-60 characters, trimmed) or null.
-- For now the location is typed by hand (Javonie, Dec 22): there is no city search yet. When one is added, its
-- structured columns (city, region, country code, place id, coordinates) come in their own migration and
-- location_name stays what's shown.
-- Anyone who can read a profile can read them; only the owner can change them (the column grants below, under the
-- profiles update policy). Lowercase indexes are there for searching people by profession or place later.
-- Additive and re-runnable. The app works before it's applied (it hides the two fields until the columns exist).
-- Rollback: rollbacks/20270106000000_profile_details.down.sql.

begin;

alter table public.profiles add column if not exists profession text;
alter table public.profiles add column if not exists location_name text;

alter table public.profiles drop constraint if exists profiles_profession_check;
alter table public.profiles add constraint profiles_profession_check
  check (profession is null or (profession = btrim(profession) and char_length(profession) between 1 and 40));
alter table public.profiles drop constraint if exists profiles_location_name_check;
alter table public.profiles add constraint profiles_location_name_check
  check (location_name is null or (location_name = btrim(location_name) and char_length(location_name) between 1 and 60));

grant update (profession, location_name) on public.profiles to authenticated;

create index if not exists profiles_profession_lower_idx on public.profiles (lower(profession)) where profession is not null;
create index if not exists profiles_location_name_lower_idx on public.profiles (lower(location_name)) where location_name is not null;

commit;
