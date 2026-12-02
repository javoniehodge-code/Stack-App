# P7 release: bulk delete (20261211000000_bulk_delete)

Database first, then the app. Each production step needs the owner's go-ahead.

1. **Preflight (read-only).** On production, check that `delete_stacks`, `delete_drafts` and
   `private.bulk_deletes` don't exist yet; that the `private` schema exists and only its owner can use it; and that
   `20261210000000` (pins) is the last migration applied.
2. **Apply** `web/supabase/migrations/20261211000000_bulk_delete.sql` (one transaction) and record it in
   `supabase_migrations.schema_migrations`; reload PostgREST's schema (`notify pgrst, 'reload schema'`).
3. **Verify (read-only):** both functions exist, `authenticated` may run them and `anon` may not; clients can't use
   `private.bulk_deletes`; no data changed (Stack and draft counts as in step 1).
4. **Merge the app.** Until then the live app doesn't call the new functions.

Rollback: roll the app back first, then `web/supabase/rollbacks/20261211000000_bulk_delete.down.sql` (removes the
functions and the request log; nothing deleted comes back).

Tests (disposable databases only): `tests/bulk_delete.test.sql` (SEL-6), `tests/bulk_delete_concurrency.sh` (four
races: a retry while the first call runs, a pin during a delete, a delete during an unpin and reorder, overlapping
deletes), `e2e/profile-select.e2e.mjs` (SEL-1 to SEL-5, SEL-7).

## Preflight and apply (Dec 2, with the owner's go-ahead)

- Preflight (read-only): no `delete_stacks`, `delete_drafts` or `private.bulk_deletes`; `private` only usable by its
  owner; last migration `20261210000000`; 8 Stacks, 2 drafts, 1 pin.
- Applied in one transaction with its `schema_migrations` row (`20261211000000`, `bulk_delete`) and a PostgREST schema
  reload.
- Verified (read-only): both functions exist (security definer), `authenticated` may run them and `anon` may not;
  `authenticated` can't use the `private` schema or read the request log (0 rows); last migration `20261211000000`;
  still 8 Stacks, 2 drafts, 1 pin (nothing changed).

Phone check (Dec 2, preview, owner): passed — select and delete one and several Stacks, a draft, Select all / Deselect all, Cancel and Back.

Next: the full set on this commit, then merging the app.
