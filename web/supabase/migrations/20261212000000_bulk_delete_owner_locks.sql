-- Profile v2, P7 fix: bulk delete locks only the caller's own rows.
--
-- 20261211000000 locked every id it was given before checking the owner, so a signed-in user could pass someone
-- else's Stack or draft ids and hold row locks on them until the call ended. delete_stacks and delete_drafts now lock
-- only rows the session owner owns. Unchanged: every id is still checked (an unknown id, someone else's, the other
-- kind, one already deleted or in another list refuses the whole set, P0002; nothing is deleted), the lock order
-- (Stack rows in id order, then the owner via the pin triggers), and retries (same request id: the first result back;
-- a different set: refused). Grants are kept by create or replace.
--
-- Re-runnable. Rollback: rollbacks/20261212000000_bulk_delete_owner_locks.down.sql (the 20261211 bodies).

begin;

create or replace function public.delete_stacks(p_ids uuid[], p_list text, p_request uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  ids  uuid[];
  seen int;
  n    int;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_request is null or p_list is null or p_list not in ('public', 'hidden') then
    raise exception 'a request id and a list are needed' using errcode = '22023';
  end if;
  ids := private.bulk_delete_ids(p_ids);
  -- One answer per request: a second call with the same id waits for the first, then gets its result.
  perform pg_advisory_xact_lock(hashtextextended(p_request::text, 0));
  seen := private.bulk_delete_seen(p_request, uid, 'stacks', ids);
  if seen is not null then
    return seen;
  end if;
  -- Lock the caller's own Stacks first (in id order; never anyone else's rows), then check every id is the caller's,
  -- published and in the expected list. Any id that isn't refuses the whole set.
  perform 1 from public.stacks where id = any(ids) and author_id = uid order by id for update;
  select count(*) into n from public.stacks s
   where s.id = any(ids) and s.author_id = uid and s.status = 'published'
     and (case when p_list = 'public' then s.visibility = 'public' else s.visibility <> 'public' end);
  if n <> cardinality(ids) then
    raise exception 'some of these stacks are no longer there to delete' using errcode = 'P0002';
  end if;
  delete from public.stacks where id = any(ids) and author_id = uid;
  get diagnostics n = row_count;
  if n <> cardinality(ids) then
    raise exception 'some of these stacks could not be deleted' using errcode = 'P0002';
  end if;
  insert into private.bulk_deletes (request_id, owner_id, kind, ids, deleted) values (p_request, uid, 'stacks', ids, n);
  return n;
end $$;

create or replace function public.delete_drafts(p_ids uuid[], p_request uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid  uuid := auth.uid();
  ids  uuid[];
  seen int;
  n    int;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_request is null then
    raise exception 'a request id is needed' using errcode = '22023';
  end if;
  ids := private.bulk_delete_ids(p_ids);
  perform pg_advisory_xact_lock(hashtextextended(p_request::text, 0));
  seen := private.bulk_delete_seen(p_request, uid, 'drafts', ids);
  if seen is not null then
    return seen;
  end if;
  -- Lock the caller's own drafts (in id order; never anyone else's rows); any id that isn't the caller's refuses all.
  perform 1 from public.drafts where id = any(ids) and owner_id = uid order by id for update;
  select count(*) into n from public.drafts d where d.id = any(ids) and d.owner_id = uid;
  if n <> cardinality(ids) then
    raise exception 'some of these drafts are no longer there to delete' using errcode = 'P0002';
  end if;
  -- Only the draft rows: an edit draft's live Stack stays as it is.
  delete from public.drafts where id = any(ids) and owner_id = uid;
  get diagnostics n = row_count;
  if n <> cardinality(ids) then
    raise exception 'some of these drafts could not be deleted' using errcode = 'P0002';
  end if;
  insert into private.bulk_deletes (request_id, owner_id, kind, ids, deleted) values (p_request, uid, 'drafts', ids, n);
  return n;
end $$;

commit;
