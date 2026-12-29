# Reports and the moderation inbox (MVP, Dec 17)

## What people see
- **Report** is in the ⋯ menu on someone else's Stack page and profile, and beside **Reply** on others' comments
  (feed comments sheet and the Stack page). Signed out, there is no Report anywhere.
- Reasons: Spam or scam, Harassment, Inappropriate content, Impersonation, Dangerous content, Other; an optional
  explanation up to 500 characters. After Send: "Thanks for letting us know", nothing about what happens next.
- A repeat report of the same thing (while its case is open, or within a day) shows the same thank-you and saves
  nothing. More than 10 reports an hour or 30 a day: "You've sent a lot of reports recently".
- The reported person is never told who reported them; reports live in the `private` schema, which the API can't reach.

## Reviewers
- Inbox: `/admin/reports` (Settings → Moderation → Reports inbox, shown to reviewers only). Anyone else gets Not found,
  and every `mod_*` database function refuses them too.
- One case per reported thing; each report kept with its reason, explanation, reporter and date, and a copy of the
  content as reported. Badges: Live, Edited since report, Deleted, Hidden.
- Status New / In review / Resolved / Dismissed, optional reviewer, internal notes, and a history of every action
  (who, when, why). A new report on a Resolved or Dismissed case reopens it as New.
- **Hide** (reason required) takes a Stack, comment or account away from everyone but its owner; **Restore** brings it
  back. A hidden account is treated as if everyone had blocked it (profile, Stacks, comments, buckets, mentions,
  follows); nothing is deleted and it can still sign in. Owners see a note on their own hidden things.
- Reports never hide anything by themselves.

## Granting access (Supabase dashboard → SQL editor; only people with dashboard access can do this)
```sql
select private.add_moderator('their_handle', 'why / who approved');  -- grant
select private.remove_moderator('their_handle');                      -- revoke
select p.handle, m.added_at, m.note from private.moderators m join public.profiles p on p.id = m.user_id;  -- list
```
Or by sign-in email (Gmail dots/+tags ignored): `select private.add_moderator_by_email('name@example.com', 'note');`
and `select private.remove_moderator_by_email('name@example.com');`.
Access is stored by account id, so it survives handle and email changes; it ends if the account is deleted.
The person needs a Stack account first.

## Tests
- `web/supabase/tests/reports_moderation.test.sql` (database: permissions, duplicates, rate limit, hide/restore,
  edited/deleted, hidden accounts).
- `web/e2e/reports.e2e.mjs` (browser: report flows, Not found for non-reviewers, inbox, hide/restore).

## Team inbox (Dec 29)
- Reports and Feedback are one page, "Team inbox" (pack: docs/packs/team-inbox). /admin/reports and /admin/feedback are
  its two sides; Settings has one "Team inbox" row. Hiding now also moves the report to Resolved, in one
  database step (mod_hide_and_resolve: both or neither); "Keep it up" moves it
  to Dismissed. Migration 20270121000000_team_inbox is read-only (list message/reason, Stack colour, author photo,
  counts); tests: `web/supabase/tests/team_inbox.test.sql`.
