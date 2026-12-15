-- Every bucket is private (Javonie, Dec 15; plain look PR 13): the app no longer offers Public or Invite Only.
-- Existing shared buckets become private, and any later insert or update is kept private (an older app version that
-- still sends 'public' or 'unlisted' is quietly made private instead of failing).

update public.buckets set visibility = 'private' where visibility <> 'private';

create or replace function private.bucket_always_private()
returns trigger
language plpgsql
as $$
begin
  new.visibility := 'private';
  return new;
end;
$$;

drop trigger if exists buckets_always_private on public.buckets;
create trigger buckets_always_private
  before insert or update of visibility on public.buckets
  for each row execute function private.bucket_always_private();
