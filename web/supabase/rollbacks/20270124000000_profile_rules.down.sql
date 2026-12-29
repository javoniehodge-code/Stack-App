-- Undoes 20270124000000_profile_rules: profile names up to 50 characters again, and dev / icon.svg are ordinary
-- usernames again.
begin;

alter table public.profiles drop constraint profiles_name_check;
alter table public.profiles add constraint profiles_name_check check (char_length(btrim(name)) between 1 and 50);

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
  if char_length(nm) < 1 or char_length(nm) > 50 then
    raise exception 'name must be 1 to 50 characters' using errcode = '22023', hint = 'name';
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
    -- the app's files at the top level (a username can contain a dot)
    'favicon.ico', 'robots.txt', 'sitemap.xml', 'manifest.json', 'manifest.webmanifest', 'icon.png', 'apple-icon.png'
  ]);
$$;

commit;
