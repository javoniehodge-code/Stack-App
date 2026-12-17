-- Editor tips pack (Dec 17): profiles.editor_tips, whether the editor shows its one-line hints under the item being
-- edited. On by default for everyone, existing accounts included. The owner changes it from the editor's Tips button,
-- the ✕ on a hint, or Settings › Editor tips; all three write this column, so it follows them across devices.
-- Additive and re-runnable. The app works before it's applied (it keeps the setting on the device until then).
-- Rollback: rollbacks/20270103000000_editor_tips.down.sql.

begin;

alter table public.profiles add column if not exists editor_tips boolean not null default true;
grant update (editor_tips) on public.profiles to authenticated;

commit;
