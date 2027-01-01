# Test environment (sign-in, Tasks 1a and 1b; drafts, Task 2a)

`sign-in.e2e.mjs` drives the real app in a browser against an isolated, local copy of Supabase, with Mailpit as the test inbox. It refuses to run unless every URL points at `localhost` or `127.0.0.1`. It never touches the live Supabase project.

## Pieces used for the Task 1a run (Nov 24, 2026)

| Piece | Version | Role |
| --- | --- | --- |
| Postgres | 16 (local, Unix socket) | Test database `stack_test`, with Supabase's roles (`anon`, `authenticated`, `service_role`, `authenticator`, `supabase_auth_admin`) and default grants |
| Supabase Auth | `supabase/gotrue` v2.198.0 | Email-code sign-in. It runs its own migrations into `auth`. |
| PostgREST | `postgrest/postgrest` v16.6 | Database API (`/rest/v1`) |
| Supabase Storage | `supabase/storage` v1.80.0 (built from source with Node 24) | Profile photos (9c, Dec 8), `/storage/v1`, file backend. Its `storage` schema is loaded before the app's migrations, with `DB_INSTALL_ROLES=false`; `storage.protect_delete` blocks SQL deletes unless `storage.allow_delete_query` is set, which the photo tests set only to clean up their own files. |
| Mailpit | `axllent/mailpit` v1.34.0 | SMTP test inbox. Codes are read through its API. |
| Gateway | small Node proxy | Routes `/auth/v1`, `/rest/v1` and `/storage/v1`, answers CORS like Supabase's gateway, and serves `supabase/templates/` to Auth |

The binaries came from the official Docker Hub images, checked against their layer digests. Docker itself wasn't available.

Use production's PostgREST version: 14.5 (Nov 30; read it with `select application_name from pg_stat_activity where application_name ilike 'postgrest%';`). Versions differ in how they treat errors: 13.0.4 and 14.5 retry a function's `40001` (serialization failure) without answering, and 16.6 returns it. This is why the editor's conflict refusal uses `PT409` (see `docs/edit-conflict-release.md`). If Docker Hub refuses with its pull rate limit, Google's mirror of it (`mirror.gcr.io`) serves the same images; check each layer against its digest.

Run PostgREST with `PGRST_DB_MAX_ROWS=1000`, Supabase's default API row limit (Dec 6): `explore.e2e.mjs` EP-6 checks that a thread longer than it still comes complete, and refuses to pass if the limit isn't on.

`reconcile-guard.test.mjs` also needs the test Postgres to listen on `127.0.0.1` (its TCP case) and an empty, unmarked `stack_test_r3` database (`UNMARKED_DB`).

Auth settings matched `supabase/config.toml`:
- 6-digit codes that expire after 600 seconds
- one code per address every 30 seconds
- sign-ups allowed, with email confirmation on
- the `sign-in-code.html` template for both the confirmation and magic-link emails

Keys were local test JWTs signed with a throwaway secret.

### Google (Task 1b)

Supabase Auth has Google's addresses built in, so the test copy reaches a stand-in for Google instead (`fake-google.mjs`):
1. Make a throwaway test CA and a certificate signed by it for `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com` and `openidconnect.googleapis.com`.
2. Start the stand-in: `node web/e2e/fake-google.mjs 8899 leaf.pem leaf.key test-client.apps.googleusercontent.com`.
3. Start Auth with:
   - Google turned on: `GOTRUE_EXTERNAL_GOOGLE_ENABLED=true`, client id `test-client.apps.googleusercontent.com`, any secret, and redirect URI `http://localhost:54321/auth/v1/callback`;
   - `HTTPS_PROXY=http://127.0.0.1:8899` and `NO_PROXY=localhost,127.0.0.1`;
   - `SSL_CERT_FILE` set to the test CA;
   - `GOTRUE_SECURITY_MANUAL_LINKING_ENABLED=true`, for Connect Google.

   Auth then gets Google's settings, keys and tokens from the stand-in. The stand-in refuses every other host.

The browser test plays Google's consent screen: it answers Auth's `/authorize` step by sending the browser straight back to Auth's callback, with a code naming the Google address to sign in as.

## Order used

1. Create a database named `stack_test_*` and apply every migration up to `20261011000000_link_only_lines.sql`.
2. Create the fixture account the old way. Sign up through Auth with a password and `{name, handle}` metadata, then confirm with the code from Mailpit. The old trigger makes their profile.
3. Apply `20261125000000_email_code_sign_in.sql`, as an upgrade, and reload PostgREST's schema cache. For the rollout check this was done with the Supabase CLI: `migration repair` for the 19 existing versions, then `db push`.
4. Mark the database as the disposable test target, and add the fixture Stack:

   ```bash
   psql "host=/tmp port=55433 dbname=stack_test_x user=postgres" -v token=<random> -v email=existing.user@stack.test -f web/e2e/fixtures.sql
   ```
5. Run `supabase/tests/email_code_sign_in.test.sql`, then the guard test and the browser test, with the same environment:

```bash
export APP_URL=http://localhost:3000 API_URL=http://localhost:54321 MAILPIT_URL=http://127.0.0.1:8025 \
  ANON_KEY=<local anon JWT> TEST_DB="host=/tmp port=55433 dbname=stack_test_x user=postgres" \
  TEST_ENV_TOKEN=<the token from step 4> EXISTING_EMAIL=existing.user@stack.test
node web/e2e/target-guard.test.mjs   # invalid targets are refused before any write
node web/e2e/sign-in.e2e.mjs         # the browser checks
node web/e2e/callback-redirect.test.mjs   # /auth/callback only returns to the app's own origin
node web/e2e/drafts.e2e.mjs          # drafts: autosave, own address, retries, leaving, publish once, edits
node web/e2e/build-typing.e2e.mjs    # create flow v4 V2: the selected card, Return/Backspace/Done/tap-away, the toolbar's Undo, phone return keys
node web/e2e/location.e2e.mjs        # create flow v4 V3: Location on Build, the city chip, not a place, Remove, publishing with and without a city
node web/e2e/reorder.e2e.mjs         # create flow v4 V4: drag to reorder (rows make room, a line shows the spot), headings move alone, Alt+arrows, heading ↑/↓
node web/e2e/profile-menu.e2e.mjs       # Profile v2 P1a: your profile's ⋯ menu (Edit profile, Share profile, Account and sign-in, Blocked accounts, Log out), Back/Escape/backdrop, the Public count on the share card; run it alone (it logs out)
node web/e2e/settings-notifications.e2e.mjs  # Settings › Notifications: clock row opens the page, defaults, instant saves, failed save reverts, quick changes with a slow reply end on the last choice, own row only
node web/e2e/edit-links-strict.e2e.mjs  # Profile v2 P3b EL-16: Edit links saves and closes under React Strict Mode; APP_URL must be a `next dev` server (Strict Mode only runs effects twice there); it refuses a production server
node web/e2e/profile-tabs.e2e.mjs       # Profile v2 P2 + P3 + P3b: your profile's six tabs (Buckets: its tiles), the ‹ › arrows and Reduce Motion, Back (P2-7), the Connect tab, the Edit links sheet (EL checks), a visitor's Connect ▾
node web/e2e/buckets-page.e2e.mjs       # Buckets PR 2 (BP-1 to BP-10): Profile › Buckets and New bucket, the visitor's Buckets tab, a bucket's page (tick, remove, visitors, Not available), Edit bucket, Delete bucket and Unsorted
node web/e2e/stack-select.e2e.mjs       # stack-page pack PR A (SP-1 to SP-12): plain rows, Select, select mode, the bucket sheet with several buckets, coloured bookmarks, Undo, a saved pick's sheet, ?choose=picks (JWT_SECRET, SHOTS; replaces buckets-add, whose Save sheet, hold menu and 🪣 marks are gone)
node web/e2e/stack-save-instant.e2e.mjs # saving picks shows at once (SI-1 to SI-4): failed/offline saves go back, removal waits for its save; own fake Supabase, no DB (APP_URL; app started with NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321)
node web/e2e/modal-scroll-lock.e2e.mjs   # the page is still behind a sheet and scrolls again once it closes (backdrop, Escape, Back): <html data-modal-open>, no :has() lock (Safari kept one applied, Dec 16); APP_URL + STACK_PATH of a public Stack, signed out, read-only
node web/e2e/buckets-home.e2e.mjs       # Buckets PR 4 (HM-1 to HM-9): Home's bucket list (counts and bar, the row of tiles, the how-to box), the For you | Following toggle, nothing signed out, nothing of another account's after switching
node web/e2e/duplicate.e2e.mjs          # Duplicate (DU-1 to DU-6): your Stack's ⋯ and the profile hold sheet, the copy in the editor, saved once changed, published independent, nothing of anyone else's, no Remix
node web/e2e/back.e2e.mjs       # browser and phone Back in the editor (Q8): Build is Exit, Finalize is ‹ Edit, panels and sheets close first, nothing while publishing; run it alone (it publishes public Stacks)
node web/e2e/published.e2e.mjs       # create flow v4 V10: the Published screen after a new Stack and an edit (Share's address and privacy, signed out, a second and a blocked account; Start another; Done), at 320–430 px and on a desktop. Run it alone: it publishes public Stacks
node web/e2e/share-update.e2e.mjs       # create flow v4 V9: no Updated: banner or Share update copy anywhere (a Stack shared before the feature was retired included), and edits never move a Stack in For you, Following (with a repost) or the profile (manual order, featured)
node web/e2e/editor-tips.e2e.mjs       # editor Tips (Dec 28): the box beside the editor at >=1320 (open until closed, kept), the Tips menu on phones and narrower windows (tap outside closes), no hint line; signed out, no database needed (APP_URL only)
node web/e2e/add-item.e2e.mjs          # the open item's + (Dec 28, replaced Duplicate): adds below, or above from the start of the name; Sec above the first item; signed out, no database needed (APP_URL only)
node web/e2e/editor-tips-sync.e2e.mjs  # editor Tips box: open/closed synced in profiles.editor_tips, before-migration fallback, and a slow first profile read never undoing a Tips click (PR 219 review); runs its own stand-in Supabase on FAKE_PORT, so start the app with NEXT_PUBLIC_SUPABASE_URL pointing at it
node web/e2e/reports.e2e.mjs            # reports MVP (RP-1 to RP-8): Report from a Stack, a comment and a profile, repeats saved once, Not found and API refusals for non-reviewers, the inbox, a case (status, reviewer, note), Hide with a reason and Restore (JWT_SECRET, ANON_KEY, SHOTS)
node web/e2e/edit-publish.e2e.mjs       # create flow v4 V8: publishing an edit (settings and privacy in one write, same address, no move), two-device conflicts, lost and late replies, the database's refusals (needs migration 20261206000000)
node --experimental-strip-types web/e2e/mentions.test.mjs   # 10j: @mentions in Stacks (choosing, editing, deleting, trimming, which @words count, the reader's parts); no network
node web/e2e/publish-feedback.e2e.mjs   # create flow v4 V7: faded Publish and its toast, the title sheet, Couldn't publish (save and still-a-draft), one Stack per tap burst, the server's limits
node web/e2e/settings-panels.e2e.mjs    # create flow v4 V6: Finalize's settings bar and its Theme, Privacy and Category panels (closing, keyboard, Reduce Motion, recovery, publishing, editing)
node web/e2e/finalize-preview.e2e.mjs   # create flow v4 V5: Finalize's feed card (5 picks, See all), its actions not live, ‹ Edit and Publish, long content
node web/e2e/typed-links.e2e.mjs     # Dec 27: typed or pasted web addresses don't count towards a heading or subheading (350), and count towards the 3 links; guest editor, no database
TEST_DB="host=/tmp ..." node --experimental-strip-types web/e2e/typed-links-align.test.mjs   # the editor and the database (private.typed_urls) agree on typed addresses and counted lengths; read-only on a local test database
node web/e2e/picks.e2e.mjs           # the pick editor: subheadings, tags, counters, limits, Undo, older content, the create flow's small details (SHOTS=<dir> saves screenshots)
node web/e2e/finalize.e2e.mjs        # the Finalize step: theme, place and city, visibility, categories, the card, publish
node web/e2e/publish-checks.e2e.mjs  # the publish checks: the red box, Publish off with its reason, the city, the Couldn't publish sheet, slugs, the server's checks
node web/e2e/plain-look-shots.e2e.mjs   # plain look baseline: one picture per screen and sheet (SHOTS=<dir>, JWT_SECRET for the cookie sign-in; LOOK=plain [SCHEME=dark]); exit 1 unless every screen in plain-look-screens.mjs was taken with no page error, into an empty folder); compare two runs with plain-look-compare.mjs <before> <after> [diffs] (exit 1 if pictures differ, 2 if either run is missing, extra, empty or unreadable pictures)
node web/e2e/legacy-draft.e2e.mjs old|new   # a draft from the previous app build is recovered by this one (run old, then new)
node --experimental-strip-types web/e2e/legacy-adopt.test.mjs   # old-draft recovery is safe to retry (no network or database)
```

The app was built and started with `NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321` and the local anon key. It was started with `SIGN_IN_RESOLVER_TOKEN` set to a random test token, whose SHA-256 hash is stored in the test database's `private.server_tokens` (see `docs/gmail-aliases-rollout.md`, setup step 4).

The Gmail migrations have their own database checks, run against a local `stack_test_*` database:
- `supabase/tests/gmail_alias_accounts.test.sql`;
- `gmail_alias_concurrency.sh`: two sign-ups at once;
- `gmail_alias_migration_race.sh`: sign-ups and an email change while the migration runs. It builds its own scratch database.
- `reconcile_email_keys.test.sql`: this one commits, so it needs the marked test database and its token. Run it through the guarded runner:

  ```bash
  TEST_DB="host=/tmp port=55433 dbname=stack_test_x user=postgres" TEST_ENV_TOKEN=<the token from step 4> \
    node web/supabase/tests/run-db-test.mjs web/supabase/tests/reconcile_email_keys.test.sql
  node web/supabase/tests/reconcile-guard.test.mjs   # same environment; proves bad targets are refused before any write
  ```

  The runner uses the same database guard as the browser test (`e2e/test-target.mjs`). The test file also checks its target itself, so plain psql is refused too unless it's given `-v test_env_token=<token>` on that database.

## Safety: what the browser test may write

Before any write, `sign-in.e2e.mjs` checks the target with read-only queries (the database part lives in `test-target.mjs`, shared with `supabase/tests/run-db-test.mjs`), and refuses (exit 2) unless all of these hold:
- every URL is local;
- `TEST_DB` is a single local Unix socket to a `stack_test_*` database;
- that database carries the marker from `fixtures.sql`, with the same token as `TEST_ENV_TOKEN`;
- `EXISTING_EMAIL` is the marker's fixture account (an `@….test` address), and owns the fixture Stack;
- the API serves the fixture Stack;
- the app's home page shows it;
- `MAILPIT_URL` answers as Mailpit.

Reads run in read-only transactions. Writes throw if attempted before the target is verified. The only writes are:
- the fixture account's likes, saves and sessions on the fixture Stack, reset at the start and end;
- the accounts this run creates (`*.<run id>@stack.test`), deleted at the end, including after a crash.

`target-guard.test.mjs` runs the browser test against 9 invalid targets and checks each one:
- exits with code 2;
- logs no write statement;
- runs no browser check.

It also checks that the real target passes `--verify-only` without writing, and that the database's row counts and timestamps don't change.

## What the browser test covers

- **Stale code check (0a).** A slow code check finishes after its sheet was closed and another was opened from a different action. Playwright holds back only the response, so the server does the work.
- **Create account while committing (0b).** A slow Create account keeps the sheet open with its progress shown; Escape and the backdrop don't close it; the flow then completes.
- **Create account failure (0c).** A failed Create account keeps the sheet and the typed values, saves nothing, and a retry works.
- **Existing user, Not now, new user, and setup closed midway** (1–4).
- **Keyboard** (6): Tab, Shift+Tab, Escape and focus return.
- **Gmail aliases** (7): signing in again with the regular address, and with dotless, `+test` and `+tag` aliases, reaches the saved account, and the code goes to the saved address. Dotted work addresses stay distinct. The sign-in routes answer the same with or without an account. Simultaneous sign-ups for one inbox create one account.
- **Continue with Google** (8):
  - a new account picks a name, then its Like runs once;
  - the same address as an email-code account signs in to it, and Save and Create resume;
  - a Gmail variation of an existing account is refused, pointing to email (the Task 1b acceptance check);
  - backing out returns to the sheet, and leaving drops the saved action;
  - a typed comment comes back;
  - Connect Google in Settings links this inbox's Google account, refuses one that belongs to another account, and then signs straight in.
- **Desktop layout** (5).

`drafts.e2e.mjs` runs the same read-only target checks first. It writes only to accounts it creates (`drafts.<run>.*@stack.test`), and removes them, with their drafts and Stacks, at the end. It covers:
- the first save, the `/drafts/<id>` address, and a refresh;
- a lost reply on a save and on a publish (neither duplicates);
- an over-limit draft;
- leaving an empty or a filled editor, and deleting a draft;
- edits to a published Stack.

The database checks are `supabase/tests/drafts.test.sql`.

`supabase/tests/allow_remix.test.sql` (Profile v2 P1b) checks that turning off "Allow others to remix your stacks" stops remixes being recorded, counted or notified (through `publish_draft` and `save_stack`), and that only the owner can change it. It needs migration `20261208000000_allow_remix` and rolls back.

`supabase/tests/comment_delete.test.sql` (Task 12c-1, CD-6 to CD-8) checks the 150-character limit for new comments and replies (older longer ones stay), that only a comment's author or its Stack's author can delete it (never directly, never signed out), that Undo puts it back as it was for whoever deleted it within 30 seconds without notifying again, that the deleted text can't be read, and that someone blocked can't comment. It needs migration `20261214000000_comment_delete` and rolls back. The browser checks are `e2e/comment-delete.e2e.mjs`. `supabase/tests/comment_delete_concurrency.sh` (CD-11) has a comment's author and its Stack's author delete it at the same moment, in both orders: one deletes it, the other finds it gone, and the count drops once. It needs the disposable database: `bash web/supabase/tests/comment_delete_concurrency.sh "host=/tmp port=55433 dbname=stack_test_x user=postgres"`.

`supabase/tests/share_update_retired.test.sql` (create flow v4 V9) checks that edits, including an older app's Save & share, never move a Stack in For you, Following or the profile, and leave the stored share history alone. It runs in one transaction and rolls back: `psql "host=/tmp port=55433 dbname=stack_test_x user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/share_update_retired.test.sql`.
- `plain-look-export-check.mjs <party-run> <other-run>`: the share images each shots run saves from Share (`<SHOTS>/exports/`) must be identical PNGs (exit 2 if missing or not 1080×1920, 1 if they differ). Since the shared-image restyle (plan PR 9) the plain look draws its own white or black images, so compare party runs with each other: a new party run against the previous one.
- `plain-look-counts.e2e.mjs` (`APP_URL [LOOKS=white,black] [SHOTS=<dir>]`): start the app with `CARD_HARNESS=1`, then it opens `/dev/card-counts` (Trending and feed cards with simulated counts, 0 to 88.8M) at 320, 375 and 390 px and fails if any action or Show all is cut, overlaps or leaves its card. Party still overflows at the widest counts, so it is opt-in.
