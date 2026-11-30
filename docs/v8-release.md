# Releasing create flow v4, V8 (publishing an edit)

V8 needs one database migration, `web/supabase/migrations/20261206000000_publish_stack_edits.sql`. It's additive:
- a new column on `stacks`, `edited_at`;
- a new table, `edit_attempts`, with row-level security on and no access for users (only the functions use it). It
  keeps each edit attempt's outcome, applied or stopped, for 30 days. A replayed attempt that went through returns
  without writing, even after later edits; a stopped one stays refused.
- a trigger and two new functions;
- `apply_stack_edit` redefined with the same signature.

## Order

1. **Apply the migration to production first.**
   - The app that's live now keeps working on it. Its Save & exit and Save & share call `apply_stack_edit`, which still
     saves. Save & share now saves without putting the Stack back in the feed, without a note and without changing its
     profile position (the agreed no-resurfacing rule).
   - Edits someone has open from before stay valid. `edited_at` is backfilled from `updated_at`, which is what those
     edits recorded as their starting version.
2. **Then deploy the app** (this branch merged to `main`, then Vercel).
   - The new editor calls `publish_stack_edit` and `edit_status`. Before the migration, publishing an edit would fail
     with "Couldn't publish" and the edits would stay in their draft. So the app must not go first.

There's no data backfill beyond `edited_at`, and no downtime. The migration takes a short lock on `stacks` while it adds
the columns and fills `edited_at`.

## Checking it worked (read-only)

- `select count(*) from public.stacks where edited_at is null;` gives 0.
- `select to_regproc('public.publish_stack_edit') is not null, to_regproc('public.edit_status') is not null;` gives `t | t`.
- `select tgname from pg_trigger where tgname = 'stacks_edited_at';` gives one row.
- `select to_regclass('public.edit_attempts') is not null, has_table_privilege('authenticated', 'public.edit_attempts', 'select');` gives `t | f`.

## Rolling back

1. **Roll the app back first**, to the version before V8.
2. **Then run `web/supabase/rollbacks/20261206000000_publish_stack_edits.down.sql`.**
   - It drops the two functions, the trigger, the `edit_attempts` table and the `edited_at` column. It also drops
     anything the earlier test versions of this migration left (`stopped_edit_attempts`, `edit_attempt`,
     `stopped_edit_attempt`), so it's safe on any version of it.
   - It restores `apply_stack_edit` as in `20261202000000_easier_publish_edit_finalize` (Save & share resurfacing again).
   - Edits published with V8 stay as they are. What's dropped holds only version stamps and attempt ids.

## Verified on the disposable test database (not production)

Re-checked after each PR #78 review fix. The latest replaced the earlier attempt-tracking (a `stopped_edit_attempts`
table and an `edit_attempt` column) with `edit_attempts`. Starting from that earlier version, the rollback removed it
cleanly.

- **Upgrade:** applied to a database at `main`. Every Stack got `edited_at` equal to its `updated_at`. Both functions
  and `edit_attempts` exist, the earlier `stopped_edit_attempts` doesn't, and users have no direct access to the table.
- **Rollback:** the down script ran cleanly. The functions, trigger, table and columns are gone, and `apply_stack_edit`
  has Save & share again.
- **Re-apply:** applying the migration again after the rollback worked, and so did a third application (it's
  re-runnable).
- **All e2e suites:** they ran against the upgraded database (see the plan's V8 status).
