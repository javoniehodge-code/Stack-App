-- Google sign-in asks for the Tundra password too (Javonie, Dec 19): after Google, the server asks whether the
-- account already has a password. If it has one, it must be typed; if not (an account made with Google), the person
-- chooses one, once. Only the signed-in account's own answer, and only true or false, never the hash.
-- Additive and re-runnable. Until it's applied the app treats every account as having a password (Google-only
-- accounts then use Forgot password once). Rollback: rollbacks/20270104000000_viewer_has_password.down.sql.

begin;

create or replace function public.viewer_has_password()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(u.encrypted_password, '') <> '' from auth.users u where u.id = auth.uid()
$$;

revoke all on function public.viewer_has_password() from public, anon;
grant execute on function public.viewer_has_password() to authenticated;

notify pgrst, 'reload schema';

commit;
