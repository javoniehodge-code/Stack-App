# Buckets release, PR 1: the database (20261213000000_buckets)

Database first, then the app. Each production step needs the owner's go-ahead. PR 1 has no app code; the app starts
using buckets in PR 2, so the database can go in well before.

1. **Preflight (read-only).** On production, check that `buckets`, `bucket_items` and none of the bucket functions
   exist yet; that the `private` schema exists; that `stack_slug`, `is_blocked_with` and `can_open_stack` are there
   with the arguments the migration uses; that `profiles` has `handle` and `name` and `stacks` has `slug`; that every
   published Stack has a slug; and that `20261212000000` is the last migration applied.
2. **Apply** `web/supabase/migrations/20261213000000_buckets.sql` (one transaction) and record it in
   `supabase_migrations.schema_migrations` (`20261213000000`, `buckets`); it reloads PostgREST's schema.
3. **Verify (read-only):** both tables exist with row-level security on and no rows; `authenticated` may read them
   (its own items only) and run the write functions, `anon` may run only `bucket_page` and `bucket_tiles`; nobody has
   insert, update or delete on either table; the `private` helpers can't be run by clients; no other data changed.
4. **Merge PR 1** (docs, the migration, its rollback and tests).

Rollback: roll the app back first (from PR 2 on it reads buckets), then
`web/supabase/rollbacks/20261213000000_buckets.down.sql`, which deletes every bucket and item.

Tests (disposable databases only): `tests/buckets.test.sql` (BD-1 to BD-9, with BD-8b for signed-out visitors), `tests/buckets_concurrency.sh` (BD-10:
the same pick into two buckets at once, two picks into one bucket at once, a bucket deleted while a pick is added).

## Preflight (Dec 4, read-only)

- No `buckets` or `bucket_items` tables and none of the 13 bucket functions; `private` exists.
- Helpers present: `can_open_stack(s stacks)`, `is_blocked_with(other uuid)`, `stack_slug(t text)`.
- `profiles` has `id`, `handle`, `name`; `stacks` has the columns used, and no published Stack lacks a slug.
- Last migration `20261212000000`. Nobody has the handle `buckets`.

The preflight above was taken before the PR #110 review fix (explicit permission checks); the fix changes only the
migration's functions and policy, so it still applies. Re-run the preflight right before applying.
