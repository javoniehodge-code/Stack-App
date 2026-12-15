# Plain look checklist

Plan: [plain-look-plan.md](plain-look-plan.md). Pictures: `project/plain-look/white/` and `black/`.

## Counts on `main` at `18c4130` (Dec 14, re-run for PR 0)

The plan's counts were taken at `984bcb8`; three PRs (share sheet, inbox, @mentions) landed since.

| What | Plan (`984bcb8`) | Now (`18c4130`) |
|---|---|---|
| CSS module files | 36 | 36 |
| Colours written out by hand in them | ~1,080 (211 different) | 1,106 (222 different) |
| The Party ink `oklch(22% 0.04 300)` | 292 | 309 |
| `2px solid` borders | ~129 | 155 |
| Hard offset shadows (`Npx Npx 0 …`) | 63 | 64 |
| Colours written out in `.tsx`/`.ts` files | — | 96 |

Biggest files: `create/Create.module.css` 241, `components/Buckets.module.css` 114, `components/Cards.module.css` 106,
`components/ThemedStack.module.css` 57, `explore/Explore.module.css` 52, `notifications/Notifications.module.css` 47.

(Counted with `grep -oE '#[0-9a-fA-F]{3,8}\b|oklch\([^)]*\)|rgba?\([^)]*\)|hsla?\([^)]*\)'` over `web/src/**/*.module.css`.)

## Screenshot check

`web/e2e/plain-look-shots.e2e.mjs` takes one picture of each screen and sheet below at 390 × 844 with the same sample
data every run; `web/e2e/plain-look-compare.mjs <before> <after> [diffs]` lists the pictures that changed. Two runs on
the same code give identical pictures. The expected names are in `web/e2e/plain-look-screens.mjs`; both scripts check
against it, so an empty or incomplete run fails:
- the runner needs an empty folder and exits 1 for any screen it didn't take, a page error or a seeding error;
- the comparator exits 2 if either folder is missing a screen, holds one not in the list, or has an empty or
  unreadable picture, and 1 if pictures differ. Run it with no `LOOK` for party, `LOOK=plain` for white, `LOOK=plain SCHEME=dark`
for black.

## Screens and sheets (one line each)

Signed out
- `out-01-feed` Home feed
- `out-02-explore` Explore
- `out-03-stack` A Stack page
- `out-04-profile` Profile (sign-in prompt)
- `out-05-sign-in-sheet` Sign-in sheet
- `out-06-sign-in-email` Sign-in sheet, email step

Signed in
- `01-feed-for-you` Home: buckets and For you · pictures 01, 14
- `01b-feed-following` Home: Following
- `01c-feed-scrolled` Home: scrolled feed cards · picture 01
- `02-explore` Explore · picture 02
- `02b-explore-search` Explore: search results
- `04-stack-dates` Stack page with dates · picture 04
- `05-stack-dates-scrolled` Stack page, scrolled · picture 05
- `23-stack-no-dates` Stack page without dates · picture 23
- `21-remixed-stack` A remix's Stack page · picture 21
- `18-comments` Comments sheet · picture 18
- `19-repost-sheet` Repost or remix sheet · picture 19
- `share-sheet` Share sheet · pictures 06, 07 (the images)
- `bucket-choose-sheet` Save to a bucket sheet
- `stack-own-more-sheet` Your Stack's ⋯ (edit, visibility, delete)
- `11-inbox` Inbox · picture 11
- `03-profile` Your profile · picture 03
- `03b-profile-scrolled` Your profile, scrolled
- `profile-menu` Profile ⋯ menu
- `12-edit-profile` Edit profile sheet · picture 12
- `profile-tab-buckets` Profile › Buckets · picture 15
- `profile-tab-drafts` Profile › Drafts · picture 16
- `profile-tab-saved` Profile › Saved
- `profile-tab-reposts` Profile › Reposts
- `13-bucket-open` A bucket's page · picture 13
- `22-profile-other-user` Someone else's profile · picture 22
- `follow-list` Followers list
- `09-editor-new` Editor, nothing open · picture 09
- `08-editor-pick-open` Editor, a pick open · picture 08
- `editor-date-panel` Editor: date panel
- `editor-tags-panel` Editor: tag picker with one tag from three groups
- `editor-tag-chips` Editor: the open pick's tag chips
- `10-finalize` Finalize · picture 10
- `settings` Settings (with the look rows once a look was chosen)
- `settings-account` Account and sign-in
- `settings-blocked` Blocked accounts
- `settings-stacks` Settings › Stacks

Not covered yet (no seeded state for them; add when their PR comes): the private-tab view (picture 17), the photo
picker, the visibility sheet, the publish toasts and errors, the public share link page, empty states.

## Status (one line per PR)

- PR 0 + PR 1 (Dec 14): baseline script and checklist; role colours for party, plain white and plain black; the look
  switch (`?look=plain`, `?scheme=dark`, hidden Settings rows). Party: 40 of 40 pictures identical to `main`.
  Links are pink in plain (owner, Dec 14).
- Baseline hardening (Dec 14): one list of expected screens; runner and comparator fail on missing, extra, empty or
  unreadable pictures and on page errors; feed order and Trending ties made stable. Party: 40 of 40 identical again.
- PR 2 (Dec 14): `Create.module.css` and `DatePanel.module.css` on the role names (`web/scripts/plain-look-colours.mjs`):
  76 party shades and 3 shadow names in `globals.css`; 2px borders on `--border-w`. Left as written: tag and status
  colours, warning and danger tints, one side shadow, a data-URL icon. Text on a kept pastel fill (tag chips) uses
  `--c-on-stack` (dark ink in every look); the script now does this and flags kept fills with no text colour of their
  own. Party: 42 of 42 identical (tag screens added); every value expands back to the original text, apart from the
  six tag chip colours added by hand, each equal to the colour they inherited.
- PR 2 owner tweaks (Dec 14, plain only, under `:root[data-look="plain"]` selectors): trash pink in white and white
  in black, copy pink in white; tags one grey fill (`--c-soft`, as in the pack) in every group; the time field takes
  the card fill and a light clock in black. New screen `editor-date-time` (a day and 8:30 to 10:45 PM picked).
  Party: 43 of 43 identical.
- PR 3 (Dec 14): Cards, ThemedStack, Detail, StackReader, PickDates, RemixMark and Repost on the role names (246
  written colours down to 22). Left as written: tag group colours (plain: one grey fill, as decided), the repost
  note's warm fill (its text now dark ink in every look), the comment highlight, a fade and a dark accent.
  Party: 43 of 43 identical; every value expands back to the original text (one equal-value line, the repost note).
  Pages these files share with later PRs (feed header, sheets, profile page) still show party colours in plain.
- PR 4 (Dec 14): Feed, HomeBuckets, Explore, Notifications, AppShell, Sheet, Share, ShareSheet, AuthSheet, Visibility,
  CommentDelete, Mentions and StackBuckets on the role names. By hand: Explore's category chips and tiles keep dark ink
  on their category colours; warm grey fills and the comment-delete box become soft/border in plain; the inbox's white
  pills become the card; the tab bar takes --c-bar. Plain `--surface` now points at --c-card (it fills sheets, dialogs
  and cards; --c-soft left them see-through). Party: 43 of 43 identical. Still party in plain: Buckets, Profile, Settings
  (PR 5).
- PR 4 follow-up (Dec 14): roles --c-on-scrim / --c-on-scrim-2 for text on the share screen's fixed dark backdrop.
- PR 5 (Dec 14): Buckets, Profile, ProfileTabs, ProfileMenu, EditProfile, EditLinks, PhotoPicker, StackActions,
  ShareCard, Settings, LinkPage, ProfileShare, Block and FollowList on the role names. By hand: bucket tiles and the
  open bucket's header keep dark ink on the bucket colour; pink-tint avatars (inbox, comments) get pink initials in
  plain; red tints become the soft fill; "Verified" green uses the success colour; share image tags one grey fill.
  The mapping script now keeps hand-added shades (hex values, non --c- plain names) when it rewrites globals.css.
  Party: 43 of 43 identical. Phase 2 colour mapping done.
- PR 5 follow-up (Dec 14): the share images keep the party palette in every look until their restyle. The off-screen
  card they are drawn from carries data-palette="party", which re-declares every :root variable at its party value
  (block written by web/scripts/plain-look-party-scope.mjs, also run by the mapping script). The shots run now saves
  the real PNG exports; plain-look-export-check.mjs found 2 of 2 differing in black before, identical after.
- PR 6 (Dec 14, plan Phase 3): shared pieces under plain only. Bottom bar (icons only, names kept for screen readers,
  current tab in text colour, ＋ a round gradient button), bottom sheet (30px corners, card fill, soft handle, dim),
  sheet buttons (pink primary, soft full-width Cancel), segmented switch (soft track, solid pill), progress bar (soft
  6px track). Cards, grid and emoji tiles come with their screens (PR 7 on). Party: 43 of 43 identical, exports too.
- PR 17 (Dec 15, plan PR 17, pack 12): Edit profile as underlined rows (no boxes), the active row's line pink, a pink
  Save pill, a pink ring and dark camera badge on the photo, the bio row growing with its text; Edit links as open
  hairline rows with a "Links" heading and Add a link in one soft box; the photo sheet and Move and scale in the shared
  sheet pieces. New shots: photo-menu, edit-links. Party: 45 of 45 identical.
- PR 18 (Dec 15, plan PR 18, pack 18-21): comments sheets (Stack page and feed) full width with "Comments" + "N ·
  title", names with "· 20m", pastel initial circles, a ♡ column (now in the feed sheet too), own circle + soft box +
  round pink send arrow; no Hide/Done: pull down or tap outside closes (lib/usePullToClose, both looks). Repost sheet
  with "by …" on the title line and open cards. Short Stacks keep the bar at the bottom. New shot: feed-comments;
  the seed adds a reply and comment likes. Party: 46 of 46 identical.
- PR 18b (Dec 15, plan PR 18b, pack 22): someone else's profile with your profile's centred head, a round back
  button, Share beside ⋯, a pink Follow (soft "Following" once followed) beside Connect ▾ (a sheet; no Connect tab),
  and the pills. "Followed by …" left out (no data yet). Party: 46 of 46 identical.
- PR 18c (save to a bucket, pack 24–28): built Dec 15 with bucket tools PR A (several buckets per pick, round checks, keep switch, Saving pill), in both looks.
- Step 19 (Dec 15, sweep of screens without a picture): the 404 page now takes the look (Next's error shell skips the
  head script), toasts are a round ink pill 46 tall, the sign-in 🎉 is a plain emoji tile, a Saved tile's bookmark
  is pink (it vanished in black), settings boxes have the pack's 22px corners and 1px edge, empty-state buttons are
  pink pills. Links are blue again in plain (owner, Dec 15: pink clashed with the dates). Checked as they were: visibility, share, profile share, block, date, follow list, link page, empty
  states (extras/sweep-*.png). Party: 46 of 46 identical.
