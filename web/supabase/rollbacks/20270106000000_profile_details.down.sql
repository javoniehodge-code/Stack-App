-- Rollback of migrations/20270106000000_profile_details.sql. The app tolerates the columns being gone (it hides the
-- Profession and Location fields and the line under the bio), so it can be rolled back in either order.

begin;

drop index if exists public.profiles_location_name_lower_idx;
drop index if exists public.profiles_profession_lower_idx;
revoke update (profession, location_name) on public.profiles from authenticated;
alter table public.profiles drop constraint if exists profiles_location_name_check;
alter table public.profiles drop constraint if exists profiles_profession_check;
alter table public.profiles drop column if exists location_name;
alter table public.profiles drop column if exists profession;

commit;
