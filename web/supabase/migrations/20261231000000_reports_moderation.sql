-- Reports and a private moderation inbox (MVP, Dec 17).
--
-- * Anyone signed in can report a published Stack, a comment or a profile they can see, with a reason and an optional
--   short explanation (submit_report). One open report per person per target; rate limited per reporter. Nothing is
--   removed because of reports alone, and the reported person is never told who reported them.
-- * Reports, cases, notes and the action log live in the `private` schema, which the API can't reach. Reviewers read
--   and act through the mod_* functions below, which refuse anyone who isn't in private.moderators. Access is granted
--   from the Supabase SQL editor only: select private.add_moderator('handle');
-- * Reviewers can hide a reported Stack, comment or account from everyone else, and restore it, with a reason. Hidden
--   content stays in the database and its owner still sees it.
--   - A hidden Stack (stacks.hidden_at) is left out by row-level security and can_open_stack, and by the listing
--     functions that bypass RLS (search, Explore categories).
--   - A hidden comment (comments.hidden_at) is left out by row-level security (counts follow, as they're read through it).
--   - A hidden account (profiles.hidden_at) is treated like an account everyone has blocked: is_blocked_with() is true
--     for it, so its profile, Stacks, comments, buckets and mentions are left out wherever blocking already applies.
--     The account isn't deleted and can still sign in and see its own things.

-- ---------------------------------------------------------------------------------------------------------------------
-- Hidden state on the content itself.
alter table public.stacks add column if not exists hidden_at timestamptz;
alter table public.comments add column if not exists hidden_at timestamptz;
alter table public.profiles add column if not exists hidden_at timestamptz;

-- ---------------------------------------------------------------------------------------------------------------------
-- Reviewers. Only the database owner (the SQL editor) can add or remove them.
create table if not exists private.moderators (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now(),
  note     text not null default ''
);
alter table private.moderators enable row level security;

create or replace function private.is_moderator()
returns boolean
language sql
stable
security definer
set search_path = private, public
as $$
  select auth.uid() is not null and exists (select 1 from private.moderators m where m.user_id = auth.uid());
$$;

-- For the app: whether to show the inbox link. Every mod_* function checks again itself.
create or replace function public.am_moderator()
returns boolean
language sql
stable
security definer
set search_path = private, public
as $$
  select private.is_moderator();
$$;
revoke execute on function public.am_moderator() from public, anon;
grant execute on function public.am_moderator() to authenticated;

create or replace function private.add_moderator(p_handle text, p_note text default '')
returns uuid
language plpgsql
security definer
set search_path = private, public
as $$
declare uid uuid;
begin
  select id into uid from public.profiles where lower(handle) = lower(btrim(p_handle, '@ '));
  if uid is null then
    raise exception 'no account with handle %', p_handle using errcode = 'P0002';
  end if;
  insert into private.moderators (user_id, note) values (uid, coalesce(p_note, ''))
  on conflict (user_id) do update set note = excluded.note;
  return uid;
end;
$$;

create or replace function private.remove_moderator(p_handle text)
returns boolean
language plpgsql
security definer
set search_path = private, public
as $$
begin
  delete from private.moderators m using public.profiles p
   where p.id = m.user_id and lower(p.handle) = lower(btrim(p_handle, '@ '));
  return found;
end;
$$;

revoke all on function private.is_moderator() from public, anon, authenticated;
revoke all on function private.add_moderator(text, text) from public, anon, authenticated;
revoke all on function private.remove_moderator(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Reports, grouped into one case per target.
create table if not exists private.report_cases (
  id              uuid primary key default gen_random_uuid(),
  target_type     text not null check (target_type in ('stack', 'comment', 'profile')),
  target_id       uuid not null,
  target_owner_id uuid,
  status          text not null default 'new' check (status in ('new', 'in_review', 'resolved', 'dismissed')),
  assignee_id     uuid references private.moderators (user_id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_report_at  timestamptz not null default now(),
  unique (target_type, target_id)
);
create index if not exists report_cases_status_idx on private.report_cases (status, last_report_at desc);

create table if not exists private.reports (
  id          uuid primary key default gen_random_uuid(),
  case_id     uuid not null references private.report_cases (id) on delete cascade,
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type text not null,
  target_id   uuid not null,
  reason      text not null check (reason in ('spam', 'harassment', 'inappropriate', 'impersonation', 'dangerous', 'other')),
  details     text check (char_length(details) <= 500),
  -- What the target looked like when it was reported (content: compared later to say "edited since").
  snapshot    jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists reports_case_idx on private.reports (case_id, created_at);
create index if not exists reports_reporter_idx on private.reports (reporter_id, created_at desc);
create index if not exists reports_reporter_target_idx on private.reports (reporter_id, target_type, target_id);

create table if not exists private.case_notes (
  id         uuid primary key default gen_random_uuid(),
  case_id    uuid not null references private.report_cases (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- Who did what, when and why. Never edited or deleted by the app.
create table if not exists private.moderation_actions (
  id          bigint generated always as identity primary key,
  case_id     uuid references private.report_cases (id) on delete set null,
  target_type text not null,
  target_id   uuid not null,
  action      text not null check (action in ('hide', 'restore', 'status', 'assign', 'reopened')),
  actor_id    uuid references public.profiles (id) on delete set null,
  reason      text,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists moderation_actions_case_idx on private.moderation_actions (case_id, created_at);

alter table private.report_cases enable row level security;
alter table private.reports enable row level security;
alter table private.case_notes enable row level security;
alter table private.moderation_actions enable row level security;
revoke all on private.moderators, private.report_cases, private.reports, private.case_notes, private.moderation_actions
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- hidden_at only changes through mod_set_hidden (which sets stack.moderation_write for its own transaction, as a
-- reviewer). Anything else that writes these rows (an owner editing their profile, an edit to a Stack) keeps it.
create or replace function private.keep_hidden_at()
returns trigger
language plpgsql
security definer
set search_path = private, public
as $$
begin
  if coalesce(current_setting('stack.moderation_write', true), '') = 'on' and private.is_moderator() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.hidden_at := null;
  else
    new.hidden_at := old.hidden_at;
  end if;
  return new;
end;
$$;

drop trigger if exists stacks_keep_hidden_at on public.stacks;
create trigger stacks_keep_hidden_at before insert or update on public.stacks
  for each row execute function private.keep_hidden_at();
drop trigger if exists comments_keep_hidden_at on public.comments;
create trigger comments_keep_hidden_at before insert or update on public.comments
  for each row execute function private.keep_hidden_at();
drop trigger if exists profiles_keep_hidden_at on public.profiles;
create trigger profiles_keep_hidden_at before insert or update on public.profiles
  for each row execute function private.keep_hidden_at();

-- ---------------------------------------------------------------------------------------------------------------------
-- Hidden accounts: as if blocked by everyone but themselves.
create or replace function public.is_blocked_with(other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select other is not null and other is distinct from auth.uid() and (
    exists (select 1 from profiles p where p.id = other and p.hidden_at is not null)
    or (auth.uid() is not null and exists (
      select 1 from blocks b
       where (b.blocker_id = auth.uid() and b.blocked_id = other)
          or (b.blocker_id = other and b.blocked_id = auth.uid())
    ))
  );
$$;

-- Hidden Stacks: their author only.
drop policy if exists "published stacks are public; drafts are private" on public.stacks;
create policy "published stacks are public; drafts are private" on public.stacks for select
  using ((status = 'published' and visibility <> 'private' and hidden_at is null and not public.is_blocked_with(author_id))
         or author_id = auth.uid());

create or replace function public.can_open_stack(s public.stacks)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select s.author_id = auth.uid()
      or (s.status = 'published' and s.visibility <> 'private' and s.hidden_at is null and not is_blocked_with(s.author_id));
$$;

-- Hidden comments: their author only.
drop policy if exists "comments on published stacks are public" on public.comments;
create policy "comments on published stacks are public" on public.comments for select using (
  not public.is_blocked_with(author_id)
  and (hidden_at is null or author_id = auth.uid())
  and exists (select 1 from public.stacks s where s.id = stack_id and s.status = 'published'));

-- Listings that bypass RLS: the same as before, without hidden Stacks.
create or replace function public.search_stacks(q text)
returns setof public.stacks
language sql
stable
security definer
set search_path = public
as $$
  select s.*
    from stacks s
    join profiles p on p.id = s.author_id
   where s.status = 'published'
     and s.visibility = 'public'
     and s.hidden_at is null
     and not is_blocked_with(s.author_id)
     and btrim(coalesce(q, '')) <> ''
     and (
       s.title ilike '%' || btrim(q) || '%'
       or s.location ilike '%' || btrim(q) || '%'
       or p.name ilike '%' || btrim(q) || '%'
       or ('@' || p.handle) ilike '%' || btrim(q) || '%'
       or exists (select 1 from unnest(s.categories) c where c ilike '%' || btrim(q) || '%')
       or exists (select 1 from stack_tags t where t.stack_id = s.id and t.tag ilike '%' || btrim(q) || '%')
     )
   order by s.likes_count desc, s.published_at desc
   limit 50;
$$;

create or replace function public.category_stacks(cat text)
returns setof public.stacks
language sql
stable
security definer
set search_path = public
as $$
  select s.*
    from stacks s
   where s.status = 'published'
     and s.visibility = 'public'
     and s.hidden_at is null
     and not is_blocked_with(s.author_id)
     and s.categories @> array[cat]
   order by s.likes_count desc, s.published_at desc
   limit 50;
$$;

create or replace function public.explore_categories(cats text[])
returns table (name text, titles text[], total integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.name,
         coalesce((
           select array_agg(x.title) from (
             select s.title from stacks s
              where s.status = 'published'
                and s.visibility = 'public'
                and s.hidden_at is null
                and not is_blocked_with(s.author_id)
                and s.categories @> array[c.name]
              order by s.likes_count desc, s.published_at desc
              limit 2) x
         ), '{}'),
         (select count(*)::int from stacks s
           where s.status = 'published'
             and s.visibility = 'public'
             and s.hidden_at is null
             and not is_blocked_with(s.author_id)
             and s.categories @> array[c.name])
    from unnest(cats) with ordinality as c(name, ord)
   order by c.ord;
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- What a target is now: { content, meta } (null when it's gone). `content` is what "edited since" compares.
create or replace function private.target_now(p_type text, p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = private, public
as $$
declare r jsonb;
begin
  if p_type = 'stack' then
    select jsonb_build_object(
             'content', jsonb_build_object('title', s.title, 'description', s.description, 'sections', s.sections),
             'meta', jsonb_build_object('owner_id', s.author_id, 'handle', p.handle, 'slug', s.slug, 'status', s.status,
                                        'visibility', s.visibility, 'hidden_at', s.hidden_at,
                                        'path', '/' || lower(p.handle) || '/' || coalesce(s.slug, s.id::text)))
      into r
      from public.stacks s join public.profiles p on p.id = s.author_id
     where s.id = p_id;
  elsif p_type = 'comment' then
    select jsonb_build_object(
             'content', jsonb_build_object('body', c.body),
             'meta', jsonb_build_object('owner_id', c.author_id, 'handle', ap.handle, 'stack_id', c.stack_id,
                                        'stack_title', s.title, 'hidden_at', c.hidden_at,
                                        'path', '/' || lower(sp.handle) || '/' || coalesce(s.slug, s.id::text) || '#comment-' || c.id))
      into r
      from public.comments c
      join public.stacks s on s.id = c.stack_id
      join public.profiles sp on sp.id = s.author_id
      left join public.profiles ap on ap.id = c.author_id
     where c.id = p_id;
  elsif p_type = 'profile' then
    select jsonb_build_object(
             'content', jsonb_build_object('handle', p.handle, 'name', p.name, 'bio', p.bio, 'photo', p.photo,
                                           'links', p.links, 'socials', p.socials),
             'meta', jsonb_build_object('owner_id', p.id, 'handle', p.handle, 'hidden_at', p.hidden_at,
                                        'path', '/' || lower(p.handle)))
      into r
      from public.profiles p
     where p.id = p_id;
  end if;
  return r;
end;
$$;
revoke all on function private.target_now(text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- Reporting. Returns 'received', 'already' (an open report of yours on it, or one in the last day) or 'limited'
-- (too many reports lately). Says nothing else about the target or what happens next.
create or replace function public.submit_report(p_type text, p_id uuid, p_reason text, p_details text default null)
returns text
language plpgsql
security definer
set search_path = private, public
as $$
declare
  me      uuid := auth.uid();
  owner   uuid;
  details text := nullif(btrim(coalesce(p_details, '')), '');
  snap    jsonb;
  cid     uuid;
  closed  boolean;
begin
  if me is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('stack', 'comment', 'profile') then
    raise exception 'invalid report target' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'impersonation', 'dangerous', 'other') then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  if char_length(details) > 500 then
    raise exception 'explanations are limited to 500 characters' using errcode = '22023';
  end if;

  -- Only something you can see now, and not your own.
  if p_type = 'stack' then
    select s.author_id into owner from public.stacks s where s.id = p_id and s.status = 'published' and public.can_open_stack(s);
  elsif p_type = 'comment' then
    select c.author_id into owner
      from public.comments c join public.stacks s on s.id = c.stack_id
     where c.id = p_id and c.hidden_at is null and not public.is_blocked_with(c.author_id)
       and s.status = 'published' and public.can_open_stack(s);
  else
    select p.id into owner from public.profiles p where p.id = p_id and not public.is_blocked_with(p.id);
  end if;
  if owner is null then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if owner = me then
    raise exception 'you can''t report your own' using errcode = '22023';
  end if;

  -- One at a time per reporter, so the checks below hold.
  perform pg_advisory_xact_lock(hashtextextended('report:' || me::text, 0));

  if exists (
    select 1 from private.reports r join private.report_cases k on k.id = r.case_id
     where r.reporter_id = me and r.target_type = p_type and r.target_id = p_id
       and (k.status in ('new', 'in_review') or r.created_at > now() - interval '1 day')
  ) then
    return 'already';
  end if;

  if (select count(*) from private.reports r where r.reporter_id = me and r.created_at > now() - interval '1 hour') >= 10
     or (select count(*) from private.reports r where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 30 then
    return 'limited';
  end if;

  snap := private.target_now(p_type, p_id);

  select k.id, k.status in ('resolved', 'dismissed') into cid, closed
    from private.report_cases k where k.target_type = p_type and k.target_id = p_id for update;
  if cid is null then
    insert into private.report_cases (target_type, target_id, target_owner_id)
    values (p_type, p_id, owner)
    on conflict (target_type, target_id) do update set last_report_at = now()
    returning id into cid;
  else
    update private.report_cases
       set last_report_at = now(), updated_at = now(), target_owner_id = owner,
           status = case when closed then 'new' else status end
     where id = cid;
    if closed then
      insert into private.moderation_actions (case_id, target_type, target_id, action, reason)
      values (cid, p_type, p_id, 'reopened', 'new report after the case was closed');
    end if;
  end if;

  insert into private.reports (case_id, reporter_id, target_type, target_id, reason, details, snapshot)
  values (cid, me, p_type, p_id, p_reason, details, coalesce(snap, '{}'::jsonb));
  return 'received';
end;
$$;
revoke execute on function public.submit_report(text, uuid, text, text) from public, anon;
grant execute on function public.submit_report(text, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- The inbox (reviewers only).
create or replace function private.require_moderator()
returns uuid
language plpgsql
stable
security definer
set search_path = private, public
as $$
begin
  if not private.is_moderator() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;
revoke all on function private.require_moderator() from public, anon, authenticated;

create or replace function private.person(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = private, public
as $$
  select case when p_id is null then null
              else coalesce((select jsonb_build_object('id', p.id, 'handle', p.handle, 'name', p.name) from public.profiles p where p.id = p_id),
                            jsonb_build_object('id', p_id, 'handle', null, 'name', 'Deleted account')) end;
$$;
revoke all on function private.person(uuid) from public, anon, authenticated;

-- 'deleted', 'hidden', 'edited' (since the first report) or 'live'.
create or replace function private.case_state(k private.report_cases, now_ jsonb)
returns text
language sql
stable
security definer
set search_path = private, public
as $$
  select case
    when now_ is null then 'deleted'
    when (now_ -> 'meta' ->> 'hidden_at') is not null then 'hidden'
    when exists (select 1 from private.reports r where r.case_id = k.id and r.snapshot -> 'content' is distinct from now_ -> 'content') then 'edited'
    else 'live' end;
$$;
revoke all on function private.case_state(private.report_cases, jsonb) from public, anon, authenticated;

-- Cases, newest report first. p_status: one status, or null for the open ones (New and In review).
create or replace function public.mod_cases(p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = private, public
as $$
declare out jsonb;
begin
  perform private.require_moderator();
  select coalesce(jsonb_agg(x.j order by x.last_report_at desc), '[]'::jsonb) into out from (
    select k.last_report_at, jsonb_build_object(
             'id', k.id, 'target_type', k.target_type, 'target_id', k.target_id, 'status', k.status,
             'assignee', private.person(k.assignee_id), 'owner', private.person(k.target_owner_id),
             'created_at', k.created_at, 'last_report_at', k.last_report_at,
             'report_count', (select count(*) from private.reports r where r.case_id = k.id),
             'reasons', (select jsonb_agg(distinct r.reason) from private.reports r where r.case_id = k.id),
             'state', private.case_state(k, t.now_),
             'summary', coalesce(t.now_, (select r.snapshot from private.reports r where r.case_id = k.id order by r.created_at desc limit 1)) -> 'content'
           ) as j
      from private.report_cases k
      cross join lateral (select private.target_now(k.target_type, k.target_id) as now_) t
     where (p_status is null and k.status in ('new', 'in_review')) or k.status = p_status
     order by k.last_report_at desc
     limit 200
  ) x;
  return out;
end;
$$;

create or replace function public.mod_case(p_case uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = private, public
as $$
declare
  k    private.report_cases;
  now_ jsonb;
begin
  perform private.require_moderator();
  select * into k from private.report_cases where id = p_case;
  if k.id is null then
    raise exception 'case not found' using errcode = 'P0002';
  end if;
  now_ := private.target_now(k.target_type, k.target_id);
  return jsonb_build_object(
    'id', k.id, 'target_type', k.target_type, 'target_id', k.target_id, 'status', k.status,
    'assignee', private.person(k.assignee_id), 'owner', private.person(k.target_owner_id),
    'created_at', k.created_at, 'last_report_at', k.last_report_at,
    'state', private.case_state(k, now_),
    'now', now_,
    'reports', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', r.id, 'reason', r.reason, 'details', r.details, 'created_at', r.created_at,
                  'reporter', private.person(r.reporter_id), 'snapshot', r.snapshot,
                  'edited_since', now_ is not null and r.snapshot -> 'content' is distinct from now_ -> 'content')
                order by r.created_at) from private.reports r where r.case_id = k.id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'created_at', n.created_at, 'author', private.person(n.author_id))
                order by n.created_at) from private.case_notes n where n.case_id = k.id), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'reason', a.reason, 'detail', a.detail, 'created_at', a.created_at, 'actor', private.person(a.actor_id))
                order by a.created_at) from private.moderation_actions a where a.case_id = k.id), '[]'::jsonb),
    'reviewers', coalesce((select jsonb_agg(private.person(m.user_id) order by p.handle) from private.moderators m join public.profiles p on p.id = m.user_id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.mod_set_status(p_case uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
declare
  me uuid := private.require_moderator();
  k  private.report_cases;
begin
  if p_status is null or p_status not in ('new', 'in_review', 'resolved', 'dismissed') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  select * into k from private.report_cases where id = p_case for update;
  if k.id is null then
    raise exception 'case not found' using errcode = 'P0002';
  end if;
  if k.status = p_status then
    return;
  end if;
  update private.report_cases set status = p_status, updated_at = now() where id = p_case;
  insert into private.moderation_actions (case_id, target_type, target_id, action, actor_id, detail)
  values (p_case, k.target_type, k.target_id, 'status', me, jsonb_build_object('from', k.status, 'to', p_status));
end;
$$;

-- p_user: a reviewer, or null to unassign.
create or replace function public.mod_assign(p_case uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
declare
  me uuid := private.require_moderator();
  k  private.report_cases;
begin
  if p_user is not null and not exists (select 1 from private.moderators where user_id = p_user) then
    raise exception 'not a reviewer' using errcode = '22023';
  end if;
  select * into k from private.report_cases where id = p_case for update;
  if k.id is null then
    raise exception 'case not found' using errcode = 'P0002';
  end if;
  if k.assignee_id is not distinct from p_user then
    return;
  end if;
  update private.report_cases set assignee_id = p_user, updated_at = now() where id = p_case;
  insert into private.moderation_actions (case_id, target_type, target_id, action, actor_id, detail)
  values (p_case, k.target_type, k.target_id, 'assign', me, jsonb_build_object('from', k.assignee_id, 'to', p_user));
end;
$$;

create or replace function public.mod_add_note(p_case uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
declare me uuid := private.require_moderator();
begin
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 2000 then
    raise exception 'notes are 1 to 2000 characters' using errcode = '22023';
  end if;
  if not exists (select 1 from private.report_cases where id = p_case) then
    raise exception 'case not found' using errcode = 'P0002';
  end if;
  insert into private.case_notes (case_id, author_id, body) values (p_case, me, btrim(p_body));
  update private.report_cases set updated_at = now() where id = p_case;
end;
$$;

-- Hide the case's target from everyone but its owner (p_hidden true), or show it again. A reason is required.
create or replace function public.mod_set_hidden(p_case uuid, p_hidden boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
declare
  me     uuid := private.require_moderator();
  k      private.report_cases;
  reason text := btrim(coalesce(p_reason, ''));
  stamp  timestamptz := case when p_hidden then now() end;
  n      int;
begin
  if p_hidden is null then
    raise exception 'say hide or restore' using errcode = '22023';
  end if;
  if char_length(reason) not between 3 and 500 then
    raise exception 'give a reason (3 to 500 characters)' using errcode = '22023';
  end if;
  select * into k from private.report_cases where id = p_case for update;
  if k.id is null then
    raise exception 'case not found' using errcode = 'P0002';
  end if;

  perform set_config('stack.moderation_write', 'on', true);
  if k.target_type = 'stack' then
    update public.stacks set hidden_at = stamp where id = k.target_id and (hidden_at is null) = p_hidden;
    get diagnostics n = row_count;
  elsif k.target_type = 'comment' then
    update public.comments set hidden_at = stamp where id = k.target_id and (hidden_at is null) = p_hidden;
    get diagnostics n = row_count;
  else
    update public.profiles set hidden_at = stamp where id = k.target_id and (hidden_at is null) = p_hidden;
    get diagnostics n = row_count;
  end if;
  perform set_config('stack.moderation_write', 'off', true);

  if n = 0 then
    if private.target_now(k.target_type, k.target_id) is null then
      raise exception 'it has been deleted' using errcode = 'P0002';
    end if;
    return; -- already as asked
  end if;
  update private.report_cases set updated_at = now(), status = case when status = 'new' then 'in_review' else status end where id = p_case;
  insert into private.moderation_actions (case_id, target_type, target_id, action, actor_id, reason)
  values (p_case, k.target_type, k.target_id, case when p_hidden then 'hide' else 'restore' end, me, reason);
end;
$$;

revoke execute on function public.mod_cases(text) from public, anon;
revoke execute on function public.mod_case(uuid) from public, anon;
revoke execute on function public.mod_set_status(uuid, text) from public, anon;
revoke execute on function public.mod_assign(uuid, uuid) from public, anon;
revoke execute on function public.mod_add_note(uuid, text) from public, anon;
revoke execute on function public.mod_set_hidden(uuid, boolean, text) from public, anon;
grant execute on function public.mod_cases(text) to authenticated;
grant execute on function public.mod_case(uuid) to authenticated;
grant execute on function public.mod_set_status(uuid, text) to authenticated;
grant execute on function public.mod_assign(uuid, uuid) to authenticated;
grant execute on function public.mod_add_note(uuid, text) to authenticated;
grant execute on function public.mod_set_hidden(uuid, boolean, text) to authenticated;
