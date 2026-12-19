-- Rollback of migrations/20270104000000_viewer_has_password.sql. The app tolerates the function being gone (every
-- account is then treated as having a password).

begin;

drop function if exists public.viewer_has_password();

commit;
