-- Reviewers by email (Javonie, Dec 17): a handle can change, so grant and revoke by the account's sign-in email too.
-- Access is stored by account id either way (private.moderators.user_id), so later handle or email changes keep it.
-- Gmail addresses match however they're written (dots, +tags, capitals), as sign-in does (private.email_key).
-- SQL editor only, like add_moderator:  select private.add_moderator_by_email('name@example.com', 'note');

create or replace function private.account_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = private, public
as $$
  select coalesce(
    (select k.user_id from private.account_email_keys k where k.email_key = private.email_key(p_email)),
    (select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1));
$$;

create or replace function private.add_moderator_by_email(p_email text, p_note text default '')
returns text
language plpgsql
security definer
set search_path = private, public
as $$
declare
  uid uuid := private.account_by_email(p_email);
  h   text;
begin
  if uid is null then
    raise exception 'no account signs in with %', p_email using errcode = 'P0002';
  end if;
  select handle into h from public.profiles where id = uid;
  if h is null then
    raise exception 'that account has no Stack profile yet' using errcode = 'P0002';
  end if;
  insert into private.moderators (user_id, note) values (uid, coalesce(p_note, ''))
  on conflict (user_id) do update set note = excluded.note;
  return '@' || h;
end;
$$;

create or replace function private.remove_moderator_by_email(p_email text)
returns boolean
language plpgsql
security definer
set search_path = private, public
as $$
begin
  delete from private.moderators where user_id = private.account_by_email(p_email);
  return found;
end;
$$;

revoke all on function private.account_by_email(text) from public, anon, authenticated;
revoke all on function private.add_moderator_by_email(text, text) from public, anon, authenticated;
revoke all on function private.remove_moderator_by_email(text) from public, anon, authenticated;
