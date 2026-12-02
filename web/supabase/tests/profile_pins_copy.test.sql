-- PIN-2 (featured → pin 1): run only on a throwaway test database WITHOUT 20261210000000_profile_pins.sql (never on
-- live). It adds seven profiles with featured Stacks of every kind, applies the migration (which commits on its own),
-- checks that only an owned, published, Public featured Stack became pin 1 and that the old columns are kept, and
-- deletes the accounts again. The database is left with the migration applied.
--   psql "host=/tmp port=55433 dbname=<throwaway test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/profile_pins_copy.test.sql

insert into auth.users (id, email)
select ('e8e8e8e8-0000-4000-8000-0000000000' || c || '1')::uuid, 'pincopy.' || c || '@stack.test' from unnest(array['a','b','c','d','e','f','9']) c;
insert into public.profiles (id, handle, name)
select ('e8e8e8e8-0000-4000-8000-0000000000' || c || '1')::uuid, 'pincopy' || c, 'Pin copy ' || c from unnest(array['a','b','c','d','e','f','9']) c
on conflict (id) do nothing;

-- One Stack per profile: a Public, b Private, c Invite Only, d none, e (features a's), f deleted, 9 unpublished.
insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
select ('e8e8e8e8-0000-4000-8000-0000000001' || c || '1')::uuid, ('e8e8e8e8-0000-4000-8000-0000000000' || c || '1')::uuid, 'Featured ' || c,
       '[{"label":null,"lines":[{"text":"One","link":null,"format":"num"}]}]', 'published',
       case c when 'b' then 'private' when 'c' then 'unlisted' else 'public' end, 1
  from unnest(array['a','b','c','f','9']) c;
update public.profiles p set pinned_stack_id = ('e8e8e8e8-0000-4000-8000-0000000001' || right(handle, 1) || '1')::uuid, pin_note = 'Caption'
 where handle in ('pincopya', 'pincopyb', 'pincopyc', 'pincopyf', 'pincopy9');
-- e features a's Stack (the old check refused that, but an old row could have it): set without the check.
alter table public.profiles disable trigger profiles_before_update;
update public.profiles set pinned_stack_id = 'e8e8e8e8-0000-4000-8000-0000000001a1' where handle = 'pincopye';
alter table public.profiles enable trigger profiles_before_update;
delete from public.stacks where id = 'e8e8e8e8-0000-4000-8000-0000000001f1';
update public.stacks set status = 'draft' where id = 'e8e8e8e8-0000-4000-8000-000000000191';

\ir ../migrations/20261210000000_profile_pins.sql

do $$
declare got text;
begin
  select string_agg(p.handle || '=' || coalesce(right(x.stack_id::text, 3) || '@' || x.position, '-'), ' ' order by p.handle) into got
    from public.profiles p left join public.profile_pins x on x.owner_id = p.id where p.handle like 'pincopy_';
  if got is distinct from 'pincopy9=- pincopya=1a1@1 pincopyb=- pincopyc=- pincopyd=- pincopye=- pincopyf=-' then
    raise exception 'PIN-2 failed: %', got;
  end if;
  -- The old columns are kept (history), caption included.
  if (select pinned_stack_id from public.profiles where handle = 'pincopya') is distinct from 'e8e8e8e8-0000-4000-8000-0000000001a1'
     or (select pin_note from public.profiles where handle = 'pincopya') <> 'Caption' then
    raise exception 'PIN-2 failed: the old featured columns changed';
  end if;
end $$;

delete from auth.users where email like 'pincopy.%@stack.test';
delete from public.profiles where handle like 'pincopy_';
\echo 'profile_pins_copy.test.sql: PIN-2 passed'
