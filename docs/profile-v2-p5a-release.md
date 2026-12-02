# P5a release: profile pins (20261210000000_profile_pins)

Database first, then the app. Each production step needs the owner's go-ahead.

1. **Preflight (read-only).** On production, check:
   - `profile_pins` doesn't exist yet;
   - `set_stack_order(uuid[])` exists, and `authenticated` may update `profiles.pinned_stack_id` / `pin_note` (column
     grants, no table-wide UPDATE grant: otherwise revoking the columns wouldn't stop old writers);
   - how many profiles have a featured Stack, and how many of those are the owner's own, published and Public (those
     become pin 1; the rest get no pin).
2. **Apply** `web/supabase/migrations/20261210000000_profile_pins.sql` (one transaction) and record it in
   `supabase_migrations.schema_migrations`; reload PostgREST's schema (`notify pgrst, 'reload schema'`).
3. **Verify (read-only):** the pins equal step 1's expected count; every pin is on its owner's published Public Stack;
   `authenticated` can no longer update `pinned_stack_id`/`pin_note` or run `set_stack_order`; `pin_stack`,
   `unpin_stack`, `set_pin_order` exist for `authenticated` only.
4. **Merge the app.** Until it's live, the current app keeps showing its own order (it doesn't read pins) and can no
   longer write the featured Stack (nothing in it does since PR #93).

Rollback: roll the app back first, then `web/supabase/rollbacks/20261210000000_profile_pins.down.sql` (pins are lost;
the featured Stack was never changed).

Locking: every pin change, including automatic unpinning when a Stack stops being Public or is deleted, holds the
owner's profile row lock until commit, always in the order Stack row, owner, pin rows (a deleted Stack's pin is removed
by a BEFORE DELETE trigger under the owner lock, before the cascade), so places stay consecutive and changes can't
deadlock. The app treats a missing pins table as no pins, and any other failure on your own profile as "Couldn't load".

Tests (disposable databases only): `tests/profile_pins.test.sql` (PIN-3 to PIN-6),
`tests/profile_pins_copy.test.sql` (PIN-2, on a database without the migration), `tests/profile_pins_concurrency.sh`
(ten races, PIN-3/PIN-5b/PIN-5c), `e2e/profile-pins.e2e.mjs` (PIN-1, PIN-5, PIN-7, PIN-8, PIN-9).

## Preflight results (Dec 1, read-only, production `pgxobjxyqorsdzjdjbtz`, Postgres 17.6)

Run in read-only transactions (`transaction_read_only = on`); nothing changed.

- Not applied yet: no `profile_pins` table, none of the new functions or triggers; last migration `20261209000000`.
- Old writers present as expected: `set_stack_order(uuid[])` exists and `authenticated` may run it; `authenticated` may
  update `profiles.pinned_stack_id` and `pin_note` through column grants only (table-wide grants are DELETE, INSERT,
  REFERENCES, SELECT, TRIGGER, TRUNCATE; no UPDATE), so revoking the two columns does stop old writers.
- Data: 2 profiles, **0 with a featured Stack**, so the copy makes **no pins** (expected pins after the migration: 0).
  9 published Stacks (Public and Private), none without a published date (the new order needs one).
- Stacks triggers: `stacks_before_write`, `stacks_edited_at`, `stacks_fork_notify`, `stacks_forks_count`,
  `stacks_respect_allow_remix`, `stacks_set_slug`; none fires on delete, so the new BEFORE DELETE trigger is the only
  one there.

## Applied (Dec 1, with the owner's go-ahead)

Steps 2 and 3 done on production: the migration ran in one transaction with its `schema_migrations` row
(`20261210000000`, `profile_pins`) and a PostgREST schema reload. Read-only verification:

- `profile_pins` exists with row security on and its one policy; 0 pins (as the preflight predicted), 0 on anything
  but the owner's published Public Stacks.
- Reading: `anon` and `authenticated` may select; neither may insert, update or delete directly.
- `pin_stack`, `unpin_stack`, `set_pin_order`: `authenticated` only (not `anon`); the trigger functions: nobody.
- Triggers: `stacks_unpin_non_public`, `stacks_unpin_before_delete` on stacks; `profile_pins_check`,
  `profile_pins_compact` on pins. Unique rules: `profile_pins_place` (deferred), `profile_pins_stack_once`.
- Old writers off: `authenticated` can no longer update `pinned_stack_id`/`pin_note` or run `set_stack_order`; other
  profile fields (e.g. `bio`) still save.
- 2 profiles and 9 published Stacks, as before.

Next: the owner's phone check on the preview (now reading the pins table), then step 4, merging the app.
