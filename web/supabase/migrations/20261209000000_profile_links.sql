-- Profile v2, P3b: more links in Edit links.
--
-- profiles.links: an ordered list of the owner's other links, [{"kind": "...", "url": "..."}], shown on Connect after
-- socials and email in this order. Each kind (newsletter, bookings, website, shop, portfolio, podcast) at most once, so
-- at most six; each URL http(s), no spaces, at most 2,048 characters. Only the owner may change it (the "update own
-- profile" policy plus a column grant). The old single link (featured_link_label/url) is left as it is: the app shows
-- it until the owner next saves Edit links, which moves it into this list and clears it. Additive and re-runnable.
-- Rollback: rollbacks/20261209000000_profile_links.down.sql. Release: database first (the app saves this column).

begin;

create or replace function public.profile_links_valid(links jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- case, so a non-list is rejected before any list function runs on it.
  select case when jsonb_typeof(links) <> 'array' then false else
         jsonb_array_length(links) <= 6
     and not exists (
       select 1 from jsonb_array_elements(links) e
        where case when jsonb_typeof(e) <> 'object' then true else
              (select count(*) from jsonb_object_keys(e)) <> 2
           or not (e ? 'kind' and e ? 'url')
           or jsonb_typeof(e -> 'kind') <> 'string' or jsonb_typeof(e -> 'url') <> 'string'
           or (e ->> 'kind') not in ('newsletter', 'bookings', 'website', 'shop', 'portfolio', 'podcast')
           or (e ->> 'url') !~* '^https?://[^[:space:]]+$'
           or char_length(e ->> 'url') > 2048 end)
     and (select count(distinct e ->> 'kind') from jsonb_array_elements(links) e) = jsonb_array_length(links)
  end
$$;

alter table public.profiles add column if not exists links jsonb not null default '[]'::jsonb;
alter table public.profiles drop constraint if exists profiles_links_valid;
alter table public.profiles add constraint profiles_links_valid check (public.profile_links_valid(links));
grant update (links) on public.profiles to authenticated;

commit;
