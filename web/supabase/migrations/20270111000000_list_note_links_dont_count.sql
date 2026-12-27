-- A list item's note (your copy, edited in its sheet) can be up to 500 characters, with web addresses typed or pasted
-- into it not counting towards that (owner, Dec 27), the same rule as a pick's subheading
-- (20270110000000_typed_links_dont_count: private.counted_length). A note also has a hard cap in all, checked before
-- any address is looked for: 500 plus 3 addresses of 2,048.
--
-- Rollback: supabase/rollbacks/20270111000000_list_note_links_dont_count.down.sql.

-- update_bucket_item: as in 20261223000000_bucket_tools.sql, with the note's length counted without typed addresses.
create or replace function public.update_bucket_item(p_item uuid, p_heading text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.bucket_owner();
  h   text := btrim(coalesce(p_heading, ''));
  n   text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if char_length(h) not between 1 and 200 then
    raise exception 'a heading of 1 to 200 characters' using errcode = '22023';
  end if;
  if char_length(coalesce(n, '')) > 500 + 3 * 2048 then
    raise exception 'a note of up to 500 characters' using errcode = '22023';
  end if;
  if private.counted_length(n) > 500 then
    raise exception 'a note of up to 500 characters' using errcode = '22023';
  end if;
  update public.bucket_items set copy = copy || jsonb_build_object('heading', h, 'note', n)
   where id = p_item and owner_id = uid;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
end $$;
