# Releasing Profile v2 P3b (Edit links redesign)

P3b needs one database migration, `web/supabase/migrations/20261209000000_profile_links.sql`. It's additive:
- **New column:** `profiles.links`, the owner's custom links in the order added, `[{type, heading, url}]`, empty by default. The owner can change it (a column grant, like `allow_remix`).
- **New check** `profiles_links_valid`, with the functions `profile_links_valid` and `profile_link_url_valid`. It allows:
  - one link per type (newsletter, bookings, website, shop, podcast, portfolio), so at most six;
  - a heading of 1–40 characters;
  - a web address: no spaces, no scheme other than http(s), a dotted host, at most 2,048 characters.
- **It copies the old single custom link** (`featured_link_label/url`) into the list.
  - The type comes from the label (Newsletter, Bookings…); any other label is Website. The heading is the label.
  - The address keeps its destination: `https://` is dropped (the app adds it back), an explicit `http://`, a query and a fragment are kept, and a trailing `/` is dropped only when there's no query or fragment.
  - A link it can't copy (say a `mailto:` address) stays only in the old columns. Before applying, the preflight counts these.
  - The old columns are kept, so the live app keeps showing the link until the new app is deployed.

## Order
1. **Apply the migration to production first.** The live app doesn't read the new column; nothing changes for it.
2. **Then deploy the app** (the PR merged, then Vercel).
   - Vercel's preview of the PR uses the production database. Until the migration is applied there, the preview shows the old single link and saves socials, but saving custom links fails with "Couldn't save right now. Try again later." (checked on the test database).

## Preflight (read-only, before applying)
- `select count(*) from public.profiles where featured_link_url is not null;` is how many links will be copied or skipped.
- Of those, the ones that won't copy: `featured_link_url !~* '^https?://'`, or an address that fails `profile_link_url_valid` once the scheme and trailing `/` are stripped.

## Preflight results (production, Dec 1, read-only)
- **Postgres 17.6.** The last applied migration is `20261208000000`. `20261209000000` isn't recorded, and the `links` column, check and functions don't exist yet.
- **Profiles:** 2. One has an old single link. It **would be copied** as a newsletter link; none would be skipped. It has no `http://`, query or fragment to keep.
- **The two update triggers on `profiles`** (`profiles_before_update`, `profiles_handle_history`) match the tested database exactly (md5 `a4cf9f53…`, `ab99d707…`), so the copy's update runs through the same code as in the tests.
- **Column update grants for `authenticated`** today: allow_remix, bio, featured_link_label, featured_link_url, handle, name, pin_note, pinned_stack_id, show_follow_counts, socials. The migration adds `links`.
- **Expected after applying:** 1 profile with one item in `links`; 0 profiles with an old link and an empty list.

## Applied to production (Dec 1, with the go-ahead)
- The migration's SQL, exactly as in PR #90, ran in one transaction together with its `supabase_migrations.schema_migrations` record (`20261209000000`, `profile_links`).
- **Read-only checks afterwards:**
  - It's recorded, and no profile has a missing or non-list `links`.
  - 1 profile has links: the old link, copied as a newsletter (a 10-character heading, the address without a scheme).
  - 0 profiles have an old link but an empty list, and the old columns are kept (1 profile).
  - The check and both functions exist. `authenticated` may update `links`; `anon` may not.

## Checking it worked (read-only)
- `select count(*) from public.profiles where featured_link_url is not null and links = '[]'::jsonb;` equals the skipped count from the preflight.
- `select conname from pg_constraint where conname = 'profiles_links_valid';` gives one row.
- `select has_column_privilege('authenticated', 'public.profiles', 'links', 'UPDATE');` gives true.

## Rolling back
1. Roll the app back first.
2. Then run `web/supabase/rollbacks/20261209000000_profile_links.down.sql`. It drops the check, the column (and with it the grant) and both functions.
   - Custom links saved in the list are lost.
   - The old single link was never removed, so the older app shows it again.

## Verified on the disposable test database (not production)
- **`supabase/tests/profile_links_copy.test.sql`** runs on a database before the migration and applies it. It shows:
  - a Shop link is copied as shop, with `https://` and the trailing `/` dropped;
  - a free label ("My blog") is copied as website, keeping its `http://`;
  - a query and fragment are kept, including a `/` at the end of a query;
  - a `mailto:` link is skipped;
  - the old columns are kept.
- **Upgrade, rollback, re-apply twice:** the column and both functions went 0 → 1 → 0 → 1.
- **`supabase/tests/profile_links.test.sql`:**
  - The check refuses 15 bad lists, including a seventh link, a repeated or unknown type, `javascript:` (also with a dot), spaces, no dotted host, too long, an empty or over-long heading, extra or missing fields, and non-lists.
  - Another account and a signed-out request can't change someone's links. The owner can, and the order is kept.
  - With the check dropped, the test fails: it accepts a seventh link.
