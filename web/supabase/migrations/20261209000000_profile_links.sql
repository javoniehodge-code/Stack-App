-- Profile v2, P3b: Edit links redesign (handoff Dec 1).
--
-- profiles.links: the owner's custom links, in the order added, shown on Connect after socials and email:
-- [{"type": "...", "heading": "...", "url": "..."}]. One link per type (newsletter, bookings, website, shop, podcast,
-- portfolio), so at most six. The heading is 1–40 characters. The url is a web address as typed, usually without
-- https:// (the app adds it when linking): no spaces, no scheme other than http(s), a dotted host, at most 2,048
-- characters. Only the owner may change it (the "update own profile" policy plus a column grant).
-- An existing single custom link (featured_link_label/url) is copied in as the first item, to the same destination
-- (query, fragment and an explicit http:// kept); those columns are kept.
-- Additive and re-runnable. Rollback: rollbacks/20261209000000_profile_links.down.sql. Release: database first.

begin;

create or replace function public.profile_link_url_valid(url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select url ~* '^(https?://)?[^[:space:]./:@]+\.[^[:space:]]{2,}$' and char_length(url) <= 2048
$$;

create or replace function public.profile_links_valid(links jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- case, so a non-list (or a non-object item) is rejected before a list or object function runs on it.
  select case when jsonb_typeof(links) <> 'array' then false else
         jsonb_array_length(links) <= 6
     and not exists (
       select 1 from jsonb_array_elements(links) e
        where case when jsonb_typeof(e) <> 'object' then true else
              (select count(*) from jsonb_object_keys(e)) <> 3
           or jsonb_typeof(e -> 'type') is distinct from 'string'
           or jsonb_typeof(e -> 'heading') is distinct from 'string'
           or jsonb_typeof(e -> 'url') is distinct from 'string'
           or (e ->> 'type') not in ('newsletter', 'bookings', 'website', 'shop', 'podcast', 'portfolio')
           or char_length(btrim(e ->> 'heading')) not between 1 and 40
           or not public.profile_link_url_valid(e ->> 'url') end)
     and (select count(distinct e ->> 'type') from jsonb_array_elements(links) e) = jsonb_array_length(links)
  end
$$;

alter table public.profiles add column if not exists links jsonb not null default '[]'::jsonb;
alter table public.profiles drop constraint if exists profiles_links_valid;
alter table public.profiles add constraint profiles_links_valid check (public.profile_links_valid(links));
grant update (links) on public.profiles to authenticated;

-- Copy an existing single custom link in, where it makes a valid item and the list is still empty. Its type comes from
-- its label (Newsletter, Bookings, …), anything else is Website; the heading is the label. A link that can't be
-- copied (say a mailto: address) stays in the old columns only.
with old as (
  select id, btrim(featured_link_label) as label,
         -- Pointing at the same place: https:// dropped (the app adds it back), an explicit http:// kept, and a trailing
         -- "/" dropped only when there's no query or fragment.
         case when btrim(featured_link_url) ~ '[?#]' then regexp_replace(btrim(featured_link_url), '^https://', '', 'i')
              else regexp_replace(regexp_replace(btrim(featured_link_url), '^https://', '', 'i'), '/$', '') end as url
    from public.profiles
   where featured_link_label is not null and featured_link_url is not null and links = '[]'::jsonb
)
update public.profiles p
   set links = jsonb_build_array(jsonb_build_object(
         'type', case when lower(old.label) in ('newsletter', 'bookings', 'website', 'shop', 'podcast', 'portfolio')
                      then lower(old.label) else 'website' end,
         'heading', left(old.label, 40),
         'url', old.url))
  from old
 where p.id = old.id and public.profile_link_url_valid(old.url) and char_length(old.label) between 1 and 40;

commit;
