-- EL-10 (copy): run only on a throwaway test database WITHOUT 20261209000000_profile_links.sql (never on live). It
-- adds four profiles, applies the migration (which commits on its own), checks the old single custom link was copied,
-- and deletes the four accounts again. The database is left with the migration applied.
--   psql "host=/tmp port=55433 dbname=<throwaway test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_links_copy.test.sql

insert into auth.users (id, email) values
  ('c9c9c9c9-0000-4000-8000-0000000000a1', 'copy.a@stack.test'),
  ('c9c9c9c9-0000-4000-8000-0000000000b1', 'copy.b@stack.test'),
  ('c9c9c9c9-0000-4000-8000-0000000000c1', 'copy.c@stack.test'),
  ('c9c9c9c9-0000-4000-8000-0000000000d1', 'copy.d@stack.test'),
  ('c9c9c9c9-0000-4000-8000-0000000000e1', 'copy.e@stack.test'),
  ('c9c9c9c9-0000-4000-8000-0000000000f1', 'copy.f@stack.test');
insert into public.profiles (id, handle, name, featured_link_label, featured_link_url) values
  ('c9c9c9c9-0000-4000-8000-0000000000a1', 'copya', 'Copy A', 'Shop', 'https://etsy.com/shop/a/'),
  ('c9c9c9c9-0000-4000-8000-0000000000b1', 'copyb', 'Copy B', 'My blog', 'http://blog.example.com'),
  ('c9c9c9c9-0000-4000-8000-0000000000c1', 'copyc', 'Copy C', 'Email me', 'mailto:c@example.com'),
  ('c9c9c9c9-0000-4000-8000-0000000000d1', 'copyd', 'Copy D', null, null),
  ('c9c9c9c9-0000-4000-8000-0000000000e1', 'copye', 'Copy E', 'Newsletter', 'https://news.example.com/join/?ref=stack#form'),
  ('c9c9c9c9-0000-4000-8000-0000000000f1', 'copyf', 'Copy F', 'Podcast', 'https://pod.example.com/show/?q=1/');
\ir ../migrations/20261209000000_profile_links.sql

do $$
declare got text;
begin
  select string_agg(handle || '=' || links::text || '|' || coalesce(featured_link_label, '-'), '  ' order by handle) into got
    from public.profiles where handle like 'copy_';
  if got is distinct from
     'copya=[{"url": "etsy.com/shop/a", "type": "shop", "heading": "Shop"}]|Shop  '
     'copyb=[{"url": "http://blog.example.com", "type": "website", "heading": "My blog"}]|My blog  '
     'copyc=[]|Email me  copyd=[]|-  '
     'copye=[{"url": "news.example.com/join/?ref=stack#form", "type": "newsletter", "heading": "Newsletter"}]|Newsletter  '
     'copyf=[{"url": "pod.example.com/show/?q=1/", "type": "podcast", "heading": "Podcast"}]|Podcast' then
    raise exception 'EL-10 failed (copy): %', got;
  end if;
end $$;

delete from auth.users where email like 'copy._@stack.test';

select 'profile_links copy ok: Shop copied as shop (https:// and a trailing / dropped); a free label as website with its http:// kept; query and fragment kept (a / inside them too); mailto: skipped; old columns kept' as result;
