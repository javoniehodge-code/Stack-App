-- Profile v2, P7: select and delete several of your Stacks or drafts at once, all or nothing.
--
-- delete_stacks(p_ids, p_list, p_request) and delete_drafts(p_ids, p_request) delete exactly the confirmed set in one
-- transaction, with the owner taken from the session. Every id is checked first; if any can't be deleted, nothing is.
-- Refused alike (22023 for a bad request, P0002 when something in the set isn't there to delete):
--   an empty set, more than 500, a repeated id; an unknown id, someone else's, the other kind (a draft id given as a
--   Stack, a Stack id given as a draft), one already deleted, or (Stacks) one no longer in the expected list: 'public'
--   (Public) or 'hidden' (Private and Invite Only). A Stack is deleted as one at a time is (its pin, saves, likes,
--   reposts and comments go with it by the existing rules; others' copies of its picks stay); an edit draft's live
--   Stack is untouched.
-- p_request: a fresh id for each confirm. Calling again with the same id (an answer that was lost) returns the first
-- result and deletes nothing more; the same id with a different set is refused. Results are kept in
-- private.bulk_deletes (owner, kind, ids, count), never readable by clients.
-- Locks follow P5a's order: the Stack rows first (in id order), then the owner (taken by the pin triggers), so a bulk
-- delete can't deadlock with pin changes or another bulk delete.
--
-- Additive and re-runnable. Rollback: rollbacks/20261211000000_bulk_delete.down.sql.

begin;

-- private already exists (email keys); only its owner can use it.
create schema if not exists private;

create table if not exists private.bulk_deletes (
  request_id uuid primary key,
  owner_id   uuid not null,
  kind       text not null check (kind in ('stacks', 'drafts')),
  ids        uuid[] not null,
  deleted    int not null,
  created_at timestamptz not null default now()
);
revoke all on private.bulk_deletes from public, anon, authenticated;

-- Shared checks; returns the ids sorted, or raises.
create or replace function private.bulk_delete_ids(p_ids uuid[])
returns uuid[] language plpgsql immutable set search_path = '' as $$
declare n int := coalesce(cardinality(p_ids), 0);
begin
  if n = 0 then
    raise exception 'nothing to delete' using errcode = '22023';
  end if;
  if n > 500 then
    raise exception 'delete up to 500 at a time' using errcode = '22023';
  end if;
  if array_position(p_ids, null) is not null or (select count(distinct x) from unnest(p_ids) x) <> n then
    raise exception 'each item once' using errcode = '22023';
  end if;
  return array(select x from unnest(p_ids) x order by x);
end $$;

-- A request already answered: the same set gets its first result back; another set is refused. Null if it's new.
create or replace function private.bulk_delete_seen(p_request uuid, p_owner uuid, p_kind text, p_ids uuid[])
returns int language plpgsql set search_path = '' as $$
declare r private.bulk_deletes;
begin
  select * into r from private.bulk_deletes where request_id = p_request;
  if not found then
    return null;
  end if;
  if r.owner_id <> p_owner or r.kind <> p_kind or r.ids <> p_ids then
    raise exception 'this request was used for a different set' using errcode = '22023';
  end if;
  return r.deleted;
end $$;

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
  -- Lock the Stacks first (in id order), then check every one is the caller's, published and in the expected list.
  perform 1 from public.stacks where id = any(ids) order by id for update;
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
  perform 1 from public.drafts where id = any(ids) order by id for update;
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

revoke execute on function public.delete_stacks(uuid[], text, uuid), public.delete_drafts(uuid[], uuid) from public, anon;
grant execute on function public.delete_stacks(uuid[], text, uuid), public.delete_drafts(uuid[], uuid) to authenticated;
revoke execute on function private.bulk_delete_ids(uuid[]), private.bulk_delete_seen(uuid, uuid, text, uuid[]) from public, anon, authenticated;

commit;
