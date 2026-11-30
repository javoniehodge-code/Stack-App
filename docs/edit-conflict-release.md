# Releasing the edit-conflict fix (V8 follow-up)

## The problem
Publishing an edit to a Stack that changed on another device should show "This stack changed on another device".

In production it hung on Publishing…:
- `publish_stack_edit` refused with SQLSTATE `40001` ("serialization failure").
- PostgREST 14.5 (production's version) retries that code itself, without limit, and never answers.
- The retries continue about 3,000 times a second on one database connection, even after the person gives up. A few
  of them could use up PostgREST's connections.

V8's checks ran on PostgREST 16.6, which returns the error, so they didn't catch it. A read-only check on Nov 30 found
no such loop running in production.

## Status
- **Database: applied to production on Nov 30** (with the go-ahead), in one transaction with its record in
  `supabase_migrations.schema_migrations` (version `20261207000000`, `edit_conflict_code`). The read-only checks after:
  one `publish_stack_edit`, using `PT409`, runnable by `authenticated` and not `anon`; no publish calls running.
- **App:** this branch, deployed when merged.

## The fix
- Migration `web/supabase/migrations/20261207000000_edit_conflict_code.sql` redefines `publish_stack_edit` only:
  - The refusal's code is `PT409`. PostgREST answers it with HTTP 409 Conflict and code `PT409`, and doesn't retry it.
  - Same signature, grants and behaviour otherwise. No table or data changes.
  - Production's current function matches the repo's V8 definition (apart from comments; checked read-only), so the
    migration replaces what it expects to.
- The editor shows the conflict dialog for `PT409`, and still for `40001`.

## Order
Either order is safe; database first stops the hang soonest.

1. **Apply the migration to production.**
   - The app that's live now gets `PT409`, which it doesn't know. It checks `edit_status`, which says the edit
     wasn't applied, and shows "Couldn't publish · Couldn't save your changes. Your edits are safe here." with Try again
     and Keep editing. Nothing hangs and nothing is lost; Replace with my version isn't offered until step 2.
2. **Deploy the app** (this branch merged to `main`, then Vercel). Conflicts show the dialog again.

## Checking it worked (read-only)
- `select prosrc like '%''PT409''%' from pg_proc where proname = 'publish_stack_edit';` gives `t`.
- `select application_name, state, now() - query_start from pg_stat_activity where application_name ilike '%postgrest%' and state <> 'idle';`
  shows no long-running publish_stack_edit calls.

## Rolling back
Run `web/supabase/rollbacks/20261207000000_edit_conflict_code.down.sql`. It restores the V8 function (`40001`, which
hangs again on 14.5). The app with the fix accepts both codes, so it doesn't need rolling back first.

## Verified on the disposable test database (not production), with PostgREST 14.5
- **Upgrade, rollback, re-apply, and a second re-apply:** the function's code went 40001 → PT409 → 40001 → PT409 → PT409,
  one function each time, `authenticated` can run it and `anon` can't.
- **Before the fix:** edit-publish's V8-6 times out on Publishing…, and the database showed the retry loop.
- **After the fix:**
  - A stale publish answers with HTTP 409 and `PT409` in under 0.01 s, with no retries after.
  - The current app (before this change) on the new database shows "Couldn't publish · Your edits are safe here".
  - The fixed app passes edit-publish 14/14 (V8-6 and V8-7 show the dialog).
