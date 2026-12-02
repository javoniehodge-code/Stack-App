-- Profile v2, P5a: up to three Public profile pins (replaces the featured Stack and manual Reorder).
--
-- public.profile_pins: one row per pinned Stack: its owner, the Stack and its place (1–3). At most three per owner
-- (place 1–3, unique per owner), a Stack pinned once. Only the owner's own published Public Stacks can be pinned.
-- Written only through pin_stack / unpin_stack / set_pin_order, which take the owner from the session (no direct
-- writes). Readable exactly when the Stack itself is (the Stack's own row rules, so blocks and Private still apply).
--
-- A pin goes automatically when its Stack stops being published and Public (any update: the Stack sheet, publishing an
-- edit, older app versions) or is deleted; the others close the gap. Making it Public again doesn't re-pin it.
--
-- Every change to an owner's pins (pin, unpin, new order, automatic unpinning and closing the gap) holds a lock on the
-- owner's profile row until it commits, so places stay 1, 2, 3 with no gap under concurrent changes. Locks are always
-- taken in the same order, the Stack row first, then the owner's profile row, then pin rows, so two changes can't
-- deadlock (a deleted Stack's pin is removed by a BEFORE DELETE trigger under the owner lock, not by the cascade).
--
-- The featured Stack (profiles.pinned_stack_id) becomes pin 1 where it is the owner's own published Public Stack.
-- pinned_stack_id, pin_note and stacks.profile_position are kept as history but no longer written: their update
-- grants and set_stack_order are withdrawn, so an older app can't add a fourth or non-Public pin or reorder profiles.
--
-- Additive and re-runnable. Rollback: rollbacks/20261210000000_profile_pins.down.sql. Release: database first.

begin;

create table if not exists public.profile_pins (
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  stack_id   uuid not null references public.stacks (id) on delete cascade,
  position   smallint not null check (position between 1 and 3),
  created_at timestamptz not null default now(),
  primary key (owner_id, stack_id),
  constraint profile_pins_stack_once unique (stack_id),
  -- Deferred, so a new order can swap places in one statement.
  constraint profile_pins_place unique (owner_id, position) deferrable initially deferred
);

alter table public.profile_pins enable row level security;
drop policy if exists "pins are visible with their stack" on public.profile_pins;
create policy "pins are visible with their stack" on public.profile_pins
  for select using (exists (select 1 from public.stacks s where s.id = stack_id));
revoke all on public.profile_pins from public, anon, authenticated;
grant select on public.profile_pins to anon, authenticated;

-- Every pin is the owner's own published Public Stack, however it's written.
create or replace function public.profile_pins_check()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.stacks s
     where s.id = new.stack_id and s.author_id = new.owner_id and s.status = 'published' and s.visibility = 'public')
  then
    raise exception 'only your own Public stacks can be pinned' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists profile_pins_check on public.profile_pins;
create trigger profile_pins_check before insert or update of owner_id, stack_id on public.profile_pins
  for each row execute function public.profile_pins_check();

-- Close the gap after a pin goes (1, 3 → 1, 2), keeping the order.
create or replace function public.profile_pins_compact()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The owner lock: already held on every path (unpin_stack, the visibility and delete triggers, a deleted profile);
  -- taken again here as a safeguard, so the gap is always closed over every committed pin.
  perform 1 from public.profiles where id = old.owner_id for update;
  update public.profile_pins p set position = r.n
    from (select stack_id, row_number() over (order by position, created_at) as n
            from public.profile_pins where owner_id = old.owner_id) r
   where p.stack_id = r.stack_id and p.position <> r.n;
  return null;
end $$;
drop trigger if exists profile_pins_compact on public.profile_pins;
create trigger profile_pins_compact after delete on public.profile_pins
  for each row execute function public.profile_pins_compact();

-- A Stack that stops being published and Public leaves the pins (whatever made the change).
create or replace function public.stacks_unpin_non_public()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The UPDATE holds this Stack's row, so no new pin of it can start (pin_stack locks it first); if it's pinned, take
  -- the owner lock (Stack, then owner: pin_stack's order) before removing it, so a pin of another Stack waits or is seen.
  if not (new.status = 'published' and new.visibility = 'public')
     and exists (select 1 from public.profile_pins where stack_id = new.id) then
    perform 1 from public.profiles where id = new.author_id for update;
    delete from public.profile_pins where stack_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists stacks_unpin_non_public on public.stacks;
create trigger stacks_unpin_non_public after update of status, visibility on public.stacks
  for each row execute function public.stacks_unpin_non_public();

-- A pinned Stack being deleted: take the owner lock, then remove its pin (closing the gap), before the deletion's
-- cascade would touch the pin row. Postgres has locked the Stack's row before BEFORE DELETE triggers run, so this keeps
-- the shared order (Stack, owner, pin rows); the cascade then finds nothing to delete.
create or replace function public.stacks_unpin_before_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.profile_pins where stack_id = old.id) then
    perform 1 from public.profiles where id = old.author_id for update;
    delete from public.profile_pins where stack_id = old.id;
  end if;
  return old;
end $$;
drop trigger if exists stacks_unpin_before_delete on public.stacks;
create trigger stacks_unpin_before_delete before delete on public.stacks
  for each row execute function public.stacks_unpin_before_delete();

-- Pin one of your Stacks to the end of your pins. Pinning one that's already pinned changes nothing. Returns its place.
create or replace function public.pin_stack(p_stack uuid)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  at  smallint;
  n   int;
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  -- Locks in the shared order: the Stack, then the owner. The Stack: a visibility change waits for this pin (and then
  -- removes it), or this waits for the change (and then refuses).
  perform 1 from public.stacks s
   where s.id = p_stack and s.author_id = uid and s.status = 'published' and s.visibility = 'public'
     for share;
  if not found then
    raise exception 'only your own Public stacks can be pinned' using errcode = '22023';
  end if;
  -- The owner: one pin change at a time, so two at once can't both take the third place, and the count below sees
  -- every committed change (including an automatic unpin).
  perform 1 from public.profiles where id = uid for update;
  select position into at from public.profile_pins where owner_id = uid and stack_id = p_stack;
  if at is not null then
    return at;
  end if;
  select count(*) into n from public.profile_pins where owner_id = uid;
  if n >= 3 then
    raise exception 'You can pin up to 3. Unpin one first.' using errcode = 'P0001', hint = 'pin_limit';
  end if;
  insert into public.profile_pins (owner_id, stack_id, position) values (uid, p_stack, n + 1);
  return n + 1;
end $$;

-- Unpin one of your Stacks (nothing if it isn't pinned). The rest close the gap.
create or replace function public.unpin_stack(p_stack uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  perform 1 from public.profiles where id = uid for update;
  delete from public.profile_pins where owner_id = uid and stack_id = p_stack;
end $$;

-- A new order for your pins: exactly your current pins, each once.
create or replace function public.set_pin_order(p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  perform 1 from public.profiles where id = uid for update;
  if p_ids is null
     or cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x)
     or array(select x from unnest(p_ids) x order by x) is distinct from
        array(select stack_id from public.profile_pins where owner_id = uid order by stack_id)
  then
    raise exception 'the new order must list exactly your pinned stacks' using errcode = '22023';
  end if;
  update public.profile_pins p set position = o.n
    from unnest(p_ids) with ordinality as o(id, n)
   where p.owner_id = uid and p.stack_id = o.id;
end $$;

revoke execute on function public.pin_stack(uuid), public.unpin_stack(uuid), public.set_pin_order(uuid[]) from public, anon;
grant execute on function public.pin_stack(uuid), public.unpin_stack(uuid), public.set_pin_order(uuid[]) to authenticated;
revoke execute on function public.profile_pins_check(), public.profile_pins_compact(), public.stacks_unpin_non_public(),
  public.stacks_unpin_before_delete() from public, anon, authenticated;

-- The featured Stack becomes pin 1, where it's the owner's own published Public Stack.
insert into public.profile_pins (owner_id, stack_id, position)
select p.id, p.pinned_stack_id, 1
  from public.profiles p
  join public.stacks s on s.id = p.pinned_stack_id and s.author_id = p.id and s.status = 'published' and s.visibility = 'public'
 -- Re-runnable: owners who have pins already are skipped. (No ON CONFLICT: it can't be used with the deferred place rule.)
 where not exists (select 1 from public.profile_pins x where x.owner_id = p.id or x.stack_id = p.pinned_stack_id);

-- The old writers: the featured Stack, its caption and the manual order are history now.
revoke update (pinned_stack_id, pin_note) on public.profiles from authenticated;
revoke execute on function public.set_stack_order(uuid[]) from authenticated;

commit;
