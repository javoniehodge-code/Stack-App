-- Rollback of migrations/20261209000000_profile_links.sql. Roll the app back first (it reads and saves profiles.links).
-- Removes the column with its check, and the two functions. Custom links saved in the list are lost; the old single
-- custom link (featured_link_label/url) was never removed, so the older app shows it again as before.

begin;

alter table public.profiles drop constraint if exists profiles_links_valid;
alter table public.profiles drop column if exists links;
drop function if exists public.profile_links_valid(jsonb);
drop function if exists public.profile_link_url_valid(text);

commit;
