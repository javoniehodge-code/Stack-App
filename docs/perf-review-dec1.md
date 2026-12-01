# Performance review — Stack page, creator profile, editor (Dec 1)

Measured before changing anything, on the disposable test environment with the production build. Real production
couldn't be measured from here (Vercel SSO protection, no network route), so production's database distance was
reproduced: the local gateway added **65 ms to every database call** (production's functions ran in iad1, Washington
D.C.; the database is in us-west-2, Oregon) and **5 ms** for the same-region case. Phone figures: Chromium at 390 px,
4× slower CPU, slow 4G (150 ms, 1.6 Mbps), empty cache. Data: a creator with 25 Public Stacks (8 picks each; the one
opened has 15 picks and 12 comments), a signed-in viewer who follows them.

## Bottlenecks found (largest first)

1. **Functions and database on opposite coasts.** Vercel ran the app in iad1; Supabase is in us-west-2. Each database
   call cost ~65 ms, and pages make 3–6 of them in a row: 160–410 ms of server time per page.
2. **Database calls in a row.** The Stack page read the author by username, then the Stack, then the author's remix
   setting (3 round trips). The editor read the Stack, then the saved edits. A creator's profile read the viewer's
   likes/saves/reposts separately for Stacks and for reposts.
3. **Font preloads competing with the first paint.** All five font files (108 KB) were preloaded, sharing a slow
   connection with the stylesheet.

Not bottlenecks: editor typing (p95 24 ms per key at 4× CPU, i.e. within a frame or two; one autosave request per
burst of typing) and tapping a pick open (~110 ms). The main thread's load work is mostly React and the framework
runtime, not app code.

## Changes

- `web/vercel.json`: functions run in **pdx1** (Portland = us-west-2), next to the database.
- Stack page: one query finds the Stack by username and slug with its author and remix setting
  (`fetchStackByHandle`); same table, filters and row-level security, so the same privacy. Older databases fall back.
- Editor (`/create?edit=`): the Stack and any saved edits are read at the same time.
- Creator profile: likes/saves/reposts read once for Stacks and reposts together; who-you-follow starts at once.
- Fonts: only Inter (body text) is preloaded; mono and display fonts load when used. Layout shift measured: 0.

## Results

Server time (median time to first byte of the page, 7 runs). Before = old code at 65 ms; code = new code at 65 ms;
after = new code at 5 ms (pdx1).

| Page | Before | Code only | After | Database calls |
| --- | --- | --- | --- | --- |
| Stack page, signed out | 231 ms | 92 ms | 29 ms | 3 → 1 |
| Stack page, signed in | 324 ms | 268 ms | 85 ms | 10 → 8 |
| Creator profile, signed out | 164 ms | 162 ms | 39 ms | 5 → 5 |
| Creator profile, signed in | 346 ms | 346 ms | 103 ms | 12 → 12 (6 → 3 when they have reposts) |
| Editor (edit a Stack) | 407 ms | 335 ms | 91 ms | 7 → 7 |

Signed-in counts include two sign-in checks that the local auth server answers over the network; production's
(asymmetric keys, cached) most likely verifies locally.

Phone, cold load (first paint / page loaded):

| Page | Before | After |
| --- | --- | --- |
| Stack page, signed out | 1152 / 2429 ms | ~950 / ~2210 ms |
| Stack page, signed in | 1268 / 2504 ms | 1032 / 2330 ms |
| Stack page, signed in, cached | 456 / 530 ms | 268 / 344 ms |
| Creator profile, signed in | 1292 / 2530 ms | 1052 / 2355 ms |
| Editor | 1324 / 2625 ms | 1032 / 2410 ms |

(Rows other than the signed-out Stack page were measured before the font change, which took a further ~100 ms off
the first paint.)

## Remaining limitations

- **Download size is now the limit on a slow phone connection:** ~385–400 KB per cold page (JS ~240 KB, fonts ~110 KB,
  CSS ~28 KB). The largest app-controlled part is the Supabase browser library (~77 KB compressed, a third of the
  JavaScript, including realtime code the app doesn't use). Loading it only when needed means changing its 19 call
  sites, including autosave and publishing, so it's left for a separate, carefully tested change.
- Each page prefetches the five bottom-bar destinations (10 small requests, ~1 KB each). They make tab switches
  instant; on Vercel each is a function call. Left as is.
- Pages still wait on 2–3 round trips (sign-in check, data, then the viewer's likes and saves). Same-region that's a
  few milliseconds each.
- Not measured on real devices or on production; the region change can only be confirmed on the deployed preview.

## Checks

- Preview deployment for this branch runs in `pdx1` (confirmed on Vercel); production stays in iad1 until merged.
- Suites that reach the changed code, on the final build: published 9/9, links 9/9, cards 22 (check 6b, Trending, only
  runs when the test Stack reaches Trending, so some runs count 21; none failed), share-update 4/4, picks 45/45,
  edit-publish 14/14, back 15/15, drafts 32/32, profile-tabs 47/47, profile-menu 17/17 (incl. the remix switch on the
  Stack page), build-typing 16/16 (incl. the iPhone Return check), publish-checks 18/18, sign-in 79/79. Private and
  Invite Only addresses for signed-out visitors and other accounts: published V10-6. No database change.
