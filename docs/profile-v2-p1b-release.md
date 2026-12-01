# Releasing Profile v2 P1b ("Allow others to remix your stacks")

P1b needs one database migration, `web/supabase/migrations/20261208000000_allow_remix.sql`. It's additive:
- **New column:** `profiles.allow_remix`, on by default, so every existing account stays as it is. The owner can change it (a column grant, like `show_follow_counts`).
- **New trigger:** `stacks_respect_allow_remix`, with its function. When the original's author has turned the setting off, it drops a new Stack's `forked_from_id`. The Stack still publishes, but no remix is recorded, counted or notified.
  - This is the same treatment as an original the remixer can't open.
  - It covers `publish_draft`, the older `save_stack` and any later path.

## Order
1. **Apply the migration to production first.** The app that's live now doesn't read the column; nothing changes for it.
2. **Then deploy the app** (this PR merged, then Vercel).
   - The new app reads the setting for the menu switch and the Stack page's Remix button.
   - If it ever ran on a database without the column:
     - the profile and Stack pages still work, with Remix shown as before;
     - only saving the switch would fail, with "Couldn't save. Try again.".
   - This was checked on the test database before the migration.

## Checking it worked (read-only)
- `select count(*) from public.profiles where allow_remix is null;` gives 0.
- `select count(*) from public.profiles where not allow_remix;` gives 0 right after the release.
- `select tgname from pg_trigger where tgname = 'stacks_respect_allow_remix';` gives one row.

## Rolling back
1. Roll the app back first.
2. Then run `web/supabase/rollbacks/20261208000000_allow_remix.down.sql`. It drops the trigger, its function and the column (and with it the grant).
   - Remixes recorded meanwhile stay.
   - Ones the setting dropped stay unrecorded.

## Verified on the disposable test database (not production)
- **Upgrade, rollback, re-apply twice:** column, trigger and function went 0 → 1 → 0 → 1. Every profile starts with the setting on.
- **`supabase/tests/allow_remix.test.sql`:**
  - The setting off drops the remix link, count and notification, via both `publish_draft` and `save_stack`.
  - The setting on records, counts and notifies the remix.
  - Only the owner can change the setting.
  - With the trigger dropped, the test fails: 2 links, 2 counts, 2 notifications.
