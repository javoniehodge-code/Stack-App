-- Rollback of migrations/20261210000000_profile_pins.sql. Roll the app back first (it reads profile_pins).
-- Removes the pins table, its functions and triggers, and gives back the old writers (the featured Stack, its caption
-- and set_stack_order). Pins are lost; the featured Stack was never changed, so the older app shows it as before.

begin;

drop trigger if exists stacks_unpin_non_public on public.stacks;
drop function if exists public.stacks_unpin_non_public();
drop trigger if exists stacks_unpin_before_delete on public.stacks;
drop function if exists public.stacks_unpin_before_delete();
drop function if exists public.pin_stack(uuid);
drop function if exists public.unpin_stack(uuid);
drop function if exists public.set_pin_order(uuid[]);
drop table if exists public.profile_pins;
drop function if exists public.profile_pins_check();
drop function if exists public.profile_pins_compact();

grant update (pinned_stack_id, pin_note) on public.profiles to authenticated;
grant execute on function public.set_stack_order(uuid[]) to authenticated;

commit;
