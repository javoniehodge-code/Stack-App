-- Team inbox (team inbox pack, Dec 29): Reports and Feedback on one admin page. Read-only additions, plus one combined hide step:
--   * target_now's meta also carries the Stack's colour and the author's photo, so the open report can show the
--     reported Stack as it looks in the app. Only meta: case_state's "edited since report" compares content, so no
--     case changes state.
--   * mod_cases also returns each case's most common reason (ties: the newest) and the newest report that has a
--     message (its reason and text), for the list rows.
--   * mod_inbox_counts: the open reports and new feedback, for the Reports / Feedback switch.
--   * mod_case lists reports, notes and history in a fixed order even when two share a time (ties by id), so the
--     page never swaps them between loads.
--   * mod_hide_and_resolve: hiding and moving the report to Resolved as one step (the only write; it adds no new rule).
-- No data, permission or report rule changes, and no existing function changes how it writes. Reviewers only, as before (private.require_moderator).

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
                                        'theme_color', s.theme_color, 'owner_photo', p.photo,
                                        'path', '/' || lower(p.handle) || '/' || coalesce(s.slug, s.id::text)))
      into r
      from public.stacks s join public.profiles p on p.id = s.author_id
     where s.id = p_id;
  elsif p_type = 'comment' then
    select jsonb_build_object(
             'content', jsonb_build_object('body', c.body),
             'meta', jsonb_build_object('owner_id', c.author_id, 'handle', ap.handle, 'stack_id', c.stack_id,
                                        'stack_title', s.title, 'hidden_at', c.hidden_at, 'owner_photo', ap.photo,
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
             'meta', jsonb_build_object('owner_id', p.id, 'handle', p.handle, 'hidden_at', p.hidden_at, 'owner_photo', p.photo,
                                        'path', '/' || lower(p.handle)))
      into r
      from public.profiles p
     where p.id = p_id;
  end if;
  return r;
end;
$$;
revoke all on function private.target_now(text, uuid) from public, anon, authenticated;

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
             'top_reason', (select r.reason from private.reports r where r.case_id = k.id
                             group by r.reason order by count(*) desc, max(r.created_at) desc limit 1),
             'latest_message', (select jsonb_build_object('reason', r.reason, 'details', r.details)
                                  from private.reports r
                                 where r.case_id = k.id and nullif(btrim(coalesce(r.details, '')), '') is not null
                                 order by r.created_at desc limit 1),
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
revoke execute on function public.mod_cases(text) from public, anon;
grant execute on function public.mod_cases(text) to authenticated;

-- The numbers on the Team inbox switch: open reports (New and In review) and new feedback.
create or replace function public.mod_inbox_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = private, public
as $$
begin
  perform private.require_moderator();
  return jsonb_build_object(
    'reports', (select count(*) from private.report_cases where status in ('new', 'in_review')),
    'feedback', (select count(*) from private.feedback where status = 'new')
  );
end;
$$;
revoke execute on function public.mod_inbox_counts() from public, anon;
grant execute on function public.mod_inbox_counts() to authenticated;

-- One open report. As before, with every list in a fixed order (ties by id).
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
                order by r.created_at, r.id) from private.reports r where r.case_id = k.id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body, 'created_at', n.created_at, 'author', private.person(n.author_id))
                order by n.created_at, n.id) from private.case_notes n where n.case_id = k.id), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('action', a.action, 'reason', a.reason, 'detail', a.detail, 'created_at', a.created_at, 'actor', private.person(a.actor_id))
                order by a.created_at, a.id) from private.moderation_actions a where a.case_id = k.id), '[]'::jsonb),
    'reviewers', coalesce((select jsonb_agg(private.person(m.user_id) order by p.handle, m.user_id) from private.moderators m join public.profiles p on p.id = m.user_id), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.mod_case(uuid) from public, anon;
grant execute on function public.mod_case(uuid) to authenticated;

-- Hide a case's target and move the case to Resolved, in one transaction (Javonie, Dec 29): both happen or neither
-- does, so a failure (or the page closing) can never leave it hidden with the report still open. It reuses the existing
-- functions, so the same checks, reason rule and history entries apply ("hide", then "status ... -> resolved").
create or replace function public.mod_hide_and_resolve(p_case uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = private, public
as $$
begin
  perform private.require_moderator();
  perform public.mod_set_hidden(p_case, true, p_reason);
  perform public.mod_set_status(p_case, 'resolved');
end;
$$;
revoke execute on function public.mod_hide_and_resolve(uuid, text) from public, anon;
grant execute on function public.mod_hide_and_resolve(uuid, text) to authenticated;
