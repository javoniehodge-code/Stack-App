-- Give feedback (beta feedback pack, Dec 29).
--
-- * Anyone signed in can send Tundra feedback: a choice (stuck / idea / worked well) and a message (submit_feedback).
--   Signed-out visitors can't (Javonie, Dec 29: no button when signed out, and the function refuses them too).
-- * Each submission keeps who sent it (the team always sees who it's from, Javonie Dec 29). `contact` says whether they
--   said Tundra may contact them about it; the email is never copied: the inbox reads the account's current email from
--   auth.users, and only when `contact` is true. A deleted account leaves the feedback with no author and no email.
-- * Feedback lives in the `private` schema, which the API can't reach. Reviewers (private.moderators, the same people
--   as the Reports inbox) read and manage it through mod_feedback / mod_feedback_set, which refuse anyone else.
-- * Spam: the same kind of per-account rate limit as submit_report (10 an hour, 30 a day).

create table if not exists private.feedback (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid references public.profiles (id) on delete set null,
  kind       text not null check (kind in ('stuck', 'idea', 'worked')),
  message    text not null check (char_length(btrim(message)) between 1 and 2000),
  contact    boolean not null default false,
  status     text not null default 'new' check (status in ('new', 'reviewed')),
  tag        text check (tag in ('create', 'publish', 'share', 'read', 'save')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.feedback enable row level security;
create index if not exists feedback_status_idx on private.feedback (status, created_at desc);
create index if not exists feedback_author_idx on private.feedback (author_id, created_at desc);

-- Sending. Returns 'received' or 'limited' (too many lately).
create or replace function public.submit_feedback(p_kind text, p_message text, p_contact boolean default false)
returns text
language plpgsql
security definer
set search_path = private, public
as $$
declare
  me  uuid := auth.uid();
  msg text := btrim(coalesce(p_message, ''));
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('stuck', 'idea', 'worked') then
    raise exception 'invalid choice' using errcode = '22023';
  end if;
  if msg = '' then
    raise exception 'write a message' using errcode = '22023';
  end if;
  if char_length(msg) > 2000 then
    raise exception 'messages are limited to 2000 characters' using errcode = '22023';
  end if;

  -- One at a time per person, so the limit below holds.
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || me::text, 0));
  if (select count(*) from private.feedback f where f.author_id = me and f.created_at > now() - interval '1 hour') >= 10
     or (select count(*) from private.feedback f where f.author_id = me and f.created_at > now() - interval '1 day') >= 30 then
    return 'limited';
  end if;

  insert into private.feedback (author_id, kind, message, contact)
  values (me, p_kind, msg, coalesce(p_contact, false));
  return 'received';
end;
$$;
revoke execute on function public.submit_feedback(text, text, boolean) from public, anon;
grant execute on function public.submit_feedback(text, text, boolean) to authenticated;

-- The inbox (reviewers only): newest first, one status or all.
create or replace function public.mod_feedback(p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = private, public
as $$
begin
  perform private.require_moderator();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', f.id,
             'kind', f.kind,
             'message', f.message,
             'contact', f.contact,
             'email', case when f.contact then (select u.email from auth.users u where u.id = f.author_id) end,
             'status', f.status,
             'tag', f.tag,
             'created_at', f.created_at,
             'author', private.person(f.author_id)
           ) order by f.created_at desc)
      from private.feedback f
     where p_status is null or f.status = p_status
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.mod_feedback(text) from public, anon;
grant execute on function public.mod_feedback(text) to authenticated;

-- Mark New / Reviewed and set or clear the task tag.
create or replace function public.mod_feedback_set(p_id uuid, p_status text, p_tag text default null)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
begin
  perform private.require_moderator();
  if p_status is null or p_status not in ('new', 'reviewed') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  if p_tag is not null and p_tag not in ('create', 'publish', 'share', 'read', 'save') then
    raise exception 'invalid tag' using errcode = '22023';
  end if;
  update private.feedback set status = p_status, tag = p_tag, updated_at = now() where id = p_id;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.mod_feedback_set(uuid, text, text) from public, anon;
grant execute on function public.mod_feedback_set(uuid, text, text) to authenticated;
