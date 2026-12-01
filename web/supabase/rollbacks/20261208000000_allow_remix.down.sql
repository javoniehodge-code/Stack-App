-- Rollback of migrations/20261208000000_allow_remix.sql. Roll the app back first (it reads profiles.allow_remix).
-- Removes the trigger, its function, the grant and the column. Remixes recorded while the setting existed stay as
-- they are; ones it dropped stay unrecorded.

begin;

drop trigger if exists stacks_respect_allow_remix on public.stacks;
drop function if exists public.stacks_respect_allow_remix();
alter table public.profiles drop column if exists allow_remix;

commit;
