-- A list item's note can be up to 350 characters (owner, Dec 27: the same as a pick's subheading,
-- 20270112000000_subheading_350; it was 500). Typed web addresses still don't count, and the hard cap is 350 plus 3
-- addresses of 2,048. No note was over 350 when this was written (the longest was 83).
--
-- Rollback: supabase/rollbacks/20270113000000_list_note_350.down.sql (back to 500).

-- update_bucket_item: as in 20270111000000_list_note_links_dont_count.sql, with notes up to 350 characters.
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
  if char_length(coalesce(n, '')) > 350 + 3 * 2048 then
    raise exception 'a note of up to 350 characters' using errcode = '22023';
  end if;
  if private.counted_length(n) > 350 then
    raise exception 'a note of up to 350 characters' using errcode = '22023';
  end if;
  update public.bucket_items set copy = copy || jsonb_build_object('heading', h, 'note', n)
   where id = p_item and owner_id = uid;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
end $$;
