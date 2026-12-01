# Releasing Profile v2 P3b (more links in Edit links)

P3b needs one database migration, `web/supabase/migrations/20261209000000_profile_links.sql`. It's additive:
- **New column:** `profiles.links`, an ordered list of `{kind, url}`, empty by default. The owner can change it (a column grant, like `allow_remix`).
- **New check** `profiles_links_valid`, with its function `profile_links_valid`. It allows:
  - at most six links;
  - each kind (newsletter, bookings, website, shop, portfolio, podcast) only once;
  - only `http(s)://` URLs, with no spaces and at most 2,048 characters.
- **Nothing is moved.** The old single custom link (`featured_link_label/url`) stays where it is.
  - The new app shows it as its kind. An older free-text label shows as Website.
  - It's moved into the list, and the old fields cleared, the next time its owner saves Edit links.

## Order
1. **Apply the migration to production first.** The app that's live now doesn't read the column; nothing changes for it.
2. **Then deploy the app** (the PR merged, then Vercel).
   - Vercel's preview of the PR uses the production database. Until the migration is applied, saving Edit links on the preview fails with a message. Profiles and Connect still show as before.

## Checking it worked (read-only)
- `select count(*) from public.profiles where links is null or links <> '[]'::jsonb;` gives 0 right after the release.
- `select conname from pg_constraint where conname = 'profiles_links_valid';` gives one row.
- `select has_column_privilege('authenticated', 'public.profiles', 'links', 'UPDATE');` gives true.

## Rolling back
1. Roll the app back first.
2. Then run `web/supabase/rollbacks/20261209000000_profile_links.down.sql`. It drops the check, the column (and with it the grant) and the function.
   - Links saved in the list are lost.
   - A profile whose old single link was moved into the list is left with no custom link.

## Verified on the disposable test database (not production)
- **Upgrade, rollback, re-apply twice:** the column and function went 0 → 1 → 0 → 1. Updating the other profile columns still works after the rollback.
- **`supabase/tests/profile_links.test.sql`:**
  - The check refuses 10 bad lists: a seventh link, a repeated kind, an unknown kind, `javascript:`, a space, over 2,048 characters, an extra field, no URL, not an object, not a list.
  - Another account and a signed-out request can't change someone's links. The owner can, and the order is kept.
  - With the check dropped, the test fails: it accepts a seventh link.
