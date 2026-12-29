-- Profile rules (hardcoded values audit, Javonie Dec 29):
--
-- * A profile name is at most 40 characters everywhere: signup already stopped at 40, Edit profile and the database
--   allowed 50. profiles_name_check and create_profile now say 40, the same as NAME_MAX in web/src/lib/handles.ts.
--   Prod's longest name was 8 characters when this was written; the check below stops if any is over 40.
-- * Two more reserved usernames, for addresses the app already uses at the top level:
--     - dev: /dev/<page> is the app's test pages (card-counts, link-preview, profile-share, share-image), so a
--       @dev Stack with one of those names could never be opened.
--     - icon.svg: /icon.svg is the site icon, so @icon.svg's profile could never be opened.
--   No profile or past username was either of them when this was written; the check below stops if one is.
--   (opengraph-image is also a top-level address, but usernames can't contain a hyphen.)
--
-- Rollback: supabase/rollbacks/20270124000000_profile_rules.down.sql

begin;

do $$
begin
  if exists (select 1 from public.profiles where char_length(btrim(name)) > 40) then
    raise exception 'a profile name is over 40 characters; shorten it before this migration';
  end if;
  if exists (select 1 from public.profiles where lower(handle) in ('dev', 'icon.svg'))
     or exists (select 1 from public.past_handles where lower(handle) in ('dev', 'icon.svg')) then
    raise exception 'dev or icon.svg is someone''s username; decide what to do with it before this migration';
  end if;
end $$;

alter table public.profiles drop constraint profiles_name_check;
alter table public.profiles add constraint profiles_name_check check (char_length(btrim(name)) between 1 and 40);

create or replace function public.create_profile(p_name text, p_handle text, p_terms_version text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  nm     text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  h      text := lower(btrim(regexp_replace(coalesce(p_handle, ''), '^@', '')));
  result public.profiles;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  select * into result from public.profiles where id = uid;
  if found then
    return result;
  end if;
  if p_terms_version is distinct from private.terms_current() then
    raise exception 'agree to the current Terms of Service first' using errcode = '22023', hint = 'terms';
  end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then
    raise exception 'name must be 1 to 40 characters' using errcode = '22023', hint = 'name';
  end if;
  if h !~ '^[a-z0-9._]{3,30}$' or h ~ '^[._]' or h ~ '[._]$' then
    raise exception 'invalid username' using errcode = '22023', hint = 'handle_invalid';
  end if;
  if public.handle_is_reserved(h) then
    raise exception 'reserved username' using errcode = '22023', hint = 'handle_reserved';
  end if;
  begin
    insert into public.profiles (id, handle, name) values (uid, h, nm) returning * into result;
  exception when unique_violation then
    -- Two requests for the same account at once: return the profile the other one made (it recorded the agreement).
    select * into result from public.profiles where id = uid;
    if found then
      return result;
    end if;
    raise exception 'username taken' using errcode = '23505', hint = 'handle_taken';
  end;
  insert into private.terms_acceptances (user_id, version) values (uid, p_terms_version)
    on conflict (user_id, version) do nothing;
  return result;
end;
$$;

-- Names the app uses for its own pages. Keep in sync with RESERVED_HANDLES in web/src/lib/handles.ts
-- (e2e/rules-align.test.mjs checks it).
create or replace function public.handle_is_reserved(h text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(h) = any (array[
    'explore', 'me', 'new', 'drafts', 'inbox', 'settings', 'help', 'terms', 'privacy', 'buckets', 'login',
    'signup', 'api', 'admin', 'about', 'support', 'stack',
    -- current top-level routes, while they exist
    's', 'u', 'create', 'profile', 'notifications', 'auth',
    -- app/dev: a @dev Stack named like one of its pages (card-counts, share-image...) could never be opened
    'dev',
    -- the app's files at the top level (a username can contain a dot)
    'favicon.ico', 'robots.txt', 'sitemap.xml', 'manifest.json', 'manifest.webmanifest', 'icon.png', 'apple-icon.png', 'icon.svg'
  ]);
$$;

commit;
