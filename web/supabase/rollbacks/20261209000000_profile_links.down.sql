-- Rollback of migrations/20261209000000_profile_links.sql. Roll the app back first (it saves profiles.links).
-- Removes the column with its check, and the function. Links saved in the list are lost; profiles whose old single
-- link was moved into the list keep no custom link.

begin;

alter table public.profiles drop constraint if exists profiles_links_valid;
alter table public.profiles drop column if exists links;
drop function if exists public.profile_links_valid(jsonb);

commit;
