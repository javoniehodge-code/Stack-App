# Profile v2 implementation plan

Prepared Nov 30, 2026 against main `c5b7ca216c259dd2b0ea138446b862f2ed637a2f` (PR #82). **Queued; implementation has not started.** Finish and review the current create-flow work, including PR #83's Back/history follow-up, before starting these slices. Real-device create-flow checks remain separately pending in [the phone checklist](phone-testing-checklist.md).

## Read first

- [Versioned handoff](../project/party-mode/profile-v2/README.md), especially `01`, `02`, `03`, `04`, `05` and `07`.
- [Repository reconciliation](../project/party-mode/profile-v2/INTEGRATION.md) resolves source conflicts and records two user answers from this integration.
- [Functional spec](stack-spec.md), [profile flow](user-flows/profile.md), and [delivery checklist](profile-v2-checklist.md).
- [Overall product plan](party-mode-build-plan.md) supplies broader dependencies. Its historical instructions about Asks, Featured and Manage stacks are superseded for this work.

The outcome is one coherent owner/visitor profile with the supplied visual design. Every slice must deliver behavior and its matching visuals together. Preserve the source export as reference. Never overwrite the repo spec with the bundled living spec or import prototype data into production.

## Confirmed architecture and product decisions

1. Retire Asks throughout the product, including creation/answer entry points, notifications and settings. This is an approved removal, not an open design question.
2. Replace Featured with up to three ordered Public Stack pins. An eligible existing featured Stack becomes pin 1. Unpinned Stacks sort by first publication, and edits never move them.
3. Retire Manage stacks and its menu links only after equivalent actions and draft return routes work on the profile/Stack page.
4. The owner has Stacks, Saved, Reposts, Drafts and Connect. Visitors have Public Stacks and Connect when links exist. Visitor queries, counts and metadata must exclude private data.
5. Preserve the existing app navigation outside Select. **In Select mode, replace it with Delete**, then restore it on exit (user answer during integration).
6. **Select all with a search selects every match**, including matches below the fold. With no query it selects the current visibility list. Never include another visibility list or unseen nonmatching records (user answer during integration).
7. Use **Invite Only** for stored `unlisted` on screen, with the clear anyone-with-the-link explanation. Public/Private/Invite Only remain the existing three modes. No invitations or new access mode.
8. Bulk deletes are all-or-nothing. Pin order is server-persisted; list/grid preference is local to the device and tab. Drafts keep their existing private storage and edit-target/base-version semantics.
9. **No buckets (decided Nov 30).** Buckets are removed for now: no Buckets tab, bucket tiles, bucket data or bucket pages, and no bucket prerequisite work. Ignore the handoff's bucket material (screenshots, AC checks and labels); P4b is removed. Visitor profiles show Public Stacks and Connect only. **Amended Dec 1:** the owner's profile gets the Buckets tab back as a "coming soon" tab (no bucket data, pages or prerequisites); visitors don't see it.

## Repository trace and reuse

| Existing implementation | Reuse or required change |
| --- | --- |
| `web/src/app/profile/page.tsx`, `ProfileScreen.tsx`, `ProfileHead.tsx`, `MyStacks.tsx` | Owner loading, signed-out gate, tabs, counts, links, featured Stack and current manual-order UI. Current main has four tabs and the old All stacks controls; several export assumptions are target behavior, not shipped behavior. |
| `web/src/app/[handle]/page.tsx`, `web/src/app/u/[handle]/page.tsx`, `UserScreen.tsx`, `BlockSheet.tsx` | Canonical/legacy profile routes, Public queries, Follow, block and viewer roles. Preserve handle redirects and bilateral blocks. |
| `web/src/components/ProfileShare.tsx`, `Share.tsx`, `Visibility.tsx` | Existing share card/image/copy actions, private-sharing guard, per-Stack edit/visibility/delete. Split menu entry from share content without duplicating share implementations. |
| `web/src/app/profile/EditProfileSheet.tsx`, `web/src/lib/socials.ts` | Profile/link validation and link rendering. Profile photo upload is still a separate broader-plan feature. |
| `web/src/lib/queries.ts`, `types.ts`, `store.ts`, `useStackActions.ts` | Current owner/saved/repost fetches, store updates and save/follow actions. Scope profile ordering changes to profile readers. Current Saved matching differs from the required title/pick search. |
| `web/src/lib/drafts.ts`, `web/src/app/drafts/[id]/page.tsx`, `create/page.tsx`, `CreateScreen.tsx`, `lib/navFlags.ts` | Private draft fetching/adoption, edit drafts, stable IDs and recovery. Current summaries contain title/count/visibility/time but need scoped preview/theme data for tiles. Preserve refreshed saved-step recovery. |
| `web/src/app/settings/SettingsScreen.tsx`, `account/`, `blocked/` | Real account and blocked-account destinations, logout. Notifications summary, preferences and remix switch require real persisted foundations. |
| `20260925000000_profile_featured.sql`, `20261002000000_youtube_social.sql`, `20261007000000_edit_published_stacks.sql` | Single `profiles.pinned_stack_id`, `pin_note`, `set_stack_order`, `profile_position` and legacy writers. Three pins need a migration and compatibility trace. |
| `20261206000000_publish_stack_edits.sql`, `20261207000000_edit_conflict_code.sql` | Current atomic edit/privacy, conflict code and attempt-history protection. Any new pin-unpin transition must work through these and the visibility RPC. |
| `web/src/components/TabBar.tsx`, `AppProviders.tsx`, `AppShell.module.css` | Reuse normal navigation, unread badge and Back/leave behavior. Add only the scoped selection-mode integration needed to temporarily replace nav. |

### Missing foundations in this checkout

No Ask model, report flow, notification-preference/digest flow, remix-permission switch or Help/Terms routes were found. Do not claim these are working merely because the export says "unchanged". Use the broader plan's Tasks 14, 22 and 24 for their requirements. Split a missing foundation into a named, reviewable dependency before enabling its profile surface. Keep user outcomes complete and don't add dead menu rows. Active coding starts with a fresh trace because create-flow work may land first.

## Back and navigation rule (every slice, from Dec 1)

Back (browser, Android's button and gesture, iPhone's swipe) must follow the natural flow. A slice isn't done until this holds.

1. **Overlays close first.** Every sheet, menu or dialog uses `useBackClose` (`web/src/lib/useBackClose.ts`): Back closes it and stays on the page under it. Every other way of closing (Cancel, Save, backdrop, Escape) goes through its `close`, so no stale step is left behind.
2. **Where you were is in the address.** In-page state you'd expect to come back to (the profile tab; later the visibility filter, list/grid, search) is kept in the address with `replaceState`. Back from a page opened there returns to it, and switching never adds Back steps.
3. **Modes end on Back.** Select and Move modes (P6, P7) end on Back before it leaves the page, the same as overlays.
4. **Written before coding.** Each slice's checks list a Back trace for every new screen, overlay and mode ("from X, open Y, Back → Z"), with a regression in its suite and a line in the phone checklist.

## Delivery sequence and acceptance

Source P-n IDs are retained for handoff traceability. The order below repairs missing dependencies in the export. P11's documentation integration is completed by this handoff; verification remains part of every slice. Each task starts with its named user outcome, scope and acceptance checks before editing code.

### P13 — Asks retired

**Outcome:** no user can create or answer an Ask or receive an ask notification. Recheck all callers, routes, notification types/preferences and server entry points. At the inspected main this is principally a requirements cleanup because no implementation was found. Record that verified no-op instead of adding code. If later main has implemented Asks, remove reachable paths and disable writes with a reviewed compatibility/data-preservation plan. Historical migrations and archived design exports remain history.

**Checks:** source Q1 and `07` D; a targeted search distinguishes the feature from ordinary English "ask" and schema tasks. Create/Remix/draft entry points and non-ask Activity remain functional. This slice can close with no application diff when the fresh trace confirms absence.

**Status: P13 verified Dec 1 (no code change needed).** At `e7d8a5e`, nothing in `web/src` or the migrations creates, answers or notifies about an Ask (the only matches are ordinary uses of the word). Production (read-only): no table, column or function named for asks; the notifications type check allows comment, reply, mention, like, save, fork, follow and repost only; no ask notifications. `stack-spec.md`, `user-flows/profile.md` and `party-mode-build-plan.md` already record Asks as removed.

### P1a — Owner header, menu and existing destinations

**Outcome:** owner opens ⋯ for Edit profile, Share profile, Account, Blocked accounts and logout. Match screenshot 24, grouping, shadows and red logout. Reuse real sheets/routes and the existing auth/session handling. Remove old header buttons when their replacements work. Preserve profile/handle/link editing and share image behavior.

**Checks:** AC-1.1–1.2 for the completed destinations; Back/Escape/backdrop, keyboard focus return, successful and failed logout/save, current follow-count preference. No private Stack count may leak into shared profile images or visitor metadata.

**Trace (Nov 30, at `3d02fb7`).** The owner's top bar has a share arrow (`ProfileShareButton`, `components/ProfileShare.tsx`) whose sheet holds the share card and actions plus, for the owner, "Settings and privacy" (`/settings`) and Log out. The header has Edit profile and Connect ▾ (links and Edit links). `/settings` lists Edit profile, Account and sign-in, Manage stack visibility, Blocked accounts and Log out; Manage stacks is also reachable from the Stacks tab. Log out signs out and goes Home with no toast. The share card is given `data.mine.length`, which for the owner counts Invite Only and Private Stacks too, so a saved profile image showed the private total. The visitor profile (`UserScreen`) uses the same share button and is P9's.

**Decisions for P1a (Nov 30):** the ⋯ circle replaces the share arrow; its sheet shows only rows that work today: Edit profile, Share profile; Account: Account and sign-in; Privacy: Blocked accounts (with the count, as `/settings` shows it); then Log out. Notifications, the remix switch, Help center and Terms are P1b's (no dead rows). The header's Edit profile button goes (the menu replaces it); Connect ▾ stays until the Connect tab replaces it (P2/P3). `/settings` stays reachable by address for now (P10). Browser Back with the sheet open closes it first, as in the editor (Q8).

**Checks (written before coding):**

- P1a-1 (AC-1.1, part): the owner's top bar shows the stack. wordmark and a ⋯ circle (36 px, white, 2 px ink border, offset ink shadow, "Profile menu"); no share arrow; no Edit profile button in the header. Connect ▾ still works.
- P1a-2 (AC-1.2, part; screenshot 24): ⋯ opens a bottom sheet over a dimmed backdrop: Edit profile, Share profile; ACCOUNT: Account and sign-in; PRIVACY: Blocked accounts (count when any); then a separate red Log out card. Group labels uppercase, groups white cards (radius 18, 2 px ink) of 50 px rows with ›. No Notifications, remix, Help or Terms row yet.
- P1a-3: each row opens the same thing as today: Edit profile opens the Edit profile sheet and a change saves (name shows in the header); Share profile opens the share sheet (Copy link copies the profile address); Account and sign-in and Blocked accounts open their screens, and Back returns to Profile with the sheet closed.
- P1a-4: the sheet closes by tapping the backdrop, Escape and browser Back (Back leaves Profile only when pressed again); focus moves into the sheet on open and back to ⋯ on close.
- P1a-5: Log out signs out, goes to Home and toasts "Logged out". (Revised during P1a: when the sign-out request fails, Supabase still ends the session on this device, so that's the same log out; "Couldn't log out. Try again." shows only if a session is still there afterwards.)
- P1a-6: a failed Edit profile save (a taken username) keeps the sheet and the typed values with the error.
- P1a-7: privacy: with 2 Public, 1 Invite Only and 1 Private Stack, the share card says "2 stacks" (Public only) and the visitor profile says 2; the owner's own header count is unchanged.
- P1a-8: the follow-count preference still works: off hides Followers/Following in the header, on shows them.
- P1a-9: at 320, 390, 430 px and a 1280 px desktop the sheet fits with nothing cut off; the bottom navigation is unchanged and stays in place.
- Visitor profiles are unchanged (P9): their share arrow, share sheet and Block still work.

**Status: P1a delivered Nov 30** (app only; no database change).

- New `web/src/app/profile/ProfileMenu.tsx` (the ⋯ circle and sheet, reusing `EditProfileSheet`, the share sheet and `fetchMyBlocks`). `ProfileShareSheet` is exported and no longer holds the owner's Settings and Log out rows; the visitor keeps the share arrow. The header's Edit profile button is gone; Connect ▾ stays (P2/P3). The share card gets the Public count.
- Log out: a failed sign-out request still ends the session on this device (Supabase clears it locally), so it's a normal log out; "Couldn't log out. Try again." shows only if a session remains (P1a-5 revised).
- `profile-menu.e2e.mjs` 11/11; it can't start on the old profile (no ⋯). Full set on the final code, with production's PostgREST (14.5): profile-menu 11/11, back 15/15, published 9/9, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, share-update 4/4, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the 4 guard and unit tests and the 7 database tests. Build, tsc and eslint (0 errors, 3 earlier warnings).
- Not changed (outside P1a): the Stack page's ⋯ turns square when focused (the app's focus style rounds corners to 4px); the profile's ⋯ keeps its circle.
- Review fix (PR #86): Tab and Shift+Tab could leave the open menu for the page behind it (Shift+Tab from Edit profile reached ⋯; Tabs reached Connect and the tabs). The menu now keeps focus inside, with AuthSheet's pattern and its `FOCUSABLE` list (exported for this). New check P1a-4b (both directions) failed before the fix and passes now; profile-menu 12/12 (Escape, Back, backdrop and focus return unchanged in P1a-4). The full set wasn't re-run for this fix.
- Not run: real phones.

### P1c — Header theme and the counts setting (requested Dec 1)

**Outcome:** the top half of every profile matches the Party Mode design (screenshots 01, 23; prototype top bar and identity block), and a ⋯ menu switch decides whether the Stack, follower and following counts show.
- Top bar: cream (`oklch(98% 0.02 95)`), 2 px ink bottom border, the wordmark "stack." in Outfit 19/800 with a pink dot (`oklch(55% 0.22 350)`).
- Identity: a 64 px ink avatar with a cream initial (Outfit 24/800), a 3 px cream border, a 2 px ink ring and a 4 px offset ink shadow; the name in Outfit 18/800, the handle 12.5 px, the counts 12 px with bold numbers, and the bio 13.5 px. Padding 18/20/4, gap 14, the bio 12 px below. The same block on someone else's profile (their actions stay as they are until P9).
- **Counts (decided Dec 1):** one switch, "Show stack and follower counts", in the ⋯ menu's Privacy group under the remix switch. Off by default. Off hides all three counts from everyone, you included; on shows all three (followers and following still open their lists). It uses the existing `show_follow_counts` (off by default; nobody has it on in production), so no migration. The switch leaves Edit profile.

**Checks (written before coding):**

- H-1: the top bar is cream with a 2 px ink bottom border; "stack." is Outfit 19/800 with a pink dot.
- H-2: the avatar is 64 px, ink, with a cream initial and the ring and offset shadow; the name is Outfit 18/800, the handle 12.5 px, the bio 13.5 px; the tab bar sits 14 px below the bio.
- H-3: someone else's profile has the same top bar and identity block.
- C-1: the ⋯ menu's Privacy group has "Show stack and follower counts" (a switch, off for a new account) under the remix switch; Edit profile no longer has a counts switch.
- C-2: off: no Stacks, Followers or Following on your own profile or on a visitor's view of it. On (saved, kept after a refresh): all three on both, and Followers opens the list.
- C-3: a failed save puts the switch back and says so inside the menu (as the remix switch does); a save that finishes after Log out is ignored.
- The P1a/P1b, P2/P3/P3b and Back checks keep passing.

**Status: P1c built Dec 1 (PR #91, pending review).** No migration: `show_follow_counts` already existed, off by default, and no production profile has it on, so everyone starts hidden.

- Reused: `ProfileBar`/`ProfileHero` (restyled, so someone else's profile matches too), the remix switch's save, revert, in-menu error and late-save guard (now `toggleSetting`, shared by both switches), `show_follow_counts`, `--display` (Outfit).
- Changed: the counts switch left Edit profile (with its styles); the share card shows "N stacks" only when counts are on; Edit links' title now uses `--display` (it named Outfit directly, which isn't how the app loads the font).
- Checks: `profile-tabs.e2e.mjs` 32/32 with H-1 to H-3 and C-1 to C-3 (on the build before P1c, H-1 and H-2 failed and C-1 timed out with no switch); `profile-menu.e2e.mjs` 17/17 (its account turns counts on for the share-card and Public-count checks; P1a-2 expects the new row). Screens at 390 px against screenshots 01 and 23.
- Background fix (phone feedback, Dec 1): behind the header and below the content the page was the app's off-white (`#fffef6`) while the bar and Stacks area were the design's cream; profile pages (yours, someone else's, signed out) are now cream throughout (`.page`). New check H-4 failed before and passes; every sampled point matches screenshot 01 (252, 249, 234). `profile-tabs.e2e.mjs` 33/33.
- Full set on `cb98a30` (production's PostgREST 14.5): profile-tabs 33/33, profile-menu 17/17, back 15/15, published 9/9, share-update 4/4, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the 4 guard and unit tests and the 9 database tests. All passed.
- Real phone (Dec 1, on the preview): the user confirmed the background fix works. The rest of §8 step 9 is pending.
- Not changed here: someone else's profile keeps its Follow and Connect ▾ buttons and underlined tabs until P9; "All stacks · Manage · Reorder" stays until P5/P10.
- Not run: real phones.

### P1b — Complete settings dependencies

**Outcome:** every menu row shown in screenshot 24 reaches a working destination and reflects persisted settings. Deliver separate outcomes as needed for Notifications with a real summary, the remix-permission switch with server enforcement, Help/Terms and report dependencies for P9. Reuse implementations if they have since landed. The export's weekly-email sample is not a default value to hard-code.

**Checks:** AC-1.2–1.3 and existing functional-spec settings/remix/report contracts. Test another account cannot change preferences and disabled remix is enforced through the real server path. Mark broader product dependencies explicitly if unavailable; do not silently hide required rows and call the full menu delivered. Sending emails, enabling push and preparing legal content follow their own existing product decisions.

**Decisions (Dec 1, the owner's answers):** P1b delivers only the remix switch. **Notifications** stays out of the menu until email or push exist (only in-app Activity exists, and the spec's preferences apply to email and push). **Help center** and **Terms and privacy policy** stay out until their text is provided; they then become pages (also at /help and /terms).

**Trace (Dec 1, at `6ddd7b1`).** Remix itself is still "coming soon" (the Stack page's Remix button only toasts), but the server already records remixes: a draft's `remixed_from` becomes the Stack's `forked_from_id` in `publish_draft` (and the older `save_stack` takes `p_forked_from`); both drop the link when the original can't be opened (`can_open_stack`). A published remix bumps the original's `forks_count` and notifies its author (triggers in `init`, `notifications`). Profiles are updated column by column (`grant update (handle, name, bio)`, later `show_follow_counts`). The Stack page shows Remix to everyone but the owner; stacks are read with `author:profiles!author_id(id,handle,name)`.

**Design.** A migration adds `profiles.allow_remix` (default on, so every existing account stays as it is), lets the owner update it, and adds one trigger on `stacks` that drops `forked_from_id` when the original's author has turned it off: the same as an original you can't open, for `publish_draft`, `save_stack` and any later path. The other person's Stack still publishes; no remix is recorded, counted or notified. The app reads the author's setting with each Stack and hides Remix when it's off. Release: database first (the app reads the new column).

**Checks (written before coding):**

- P1b-1 (AC-1.2 part, AC-1.3; screenshot 25): the menu's PRIVACY group shows "Allow others to remix your stacks" with a switch, then Blocked accounts. It's on for existing and new accounts. On is pink with a white knob, off grey. Tapping the row or the switch toggles it, and it's saved (a refresh keeps it).
- P1b-2: the switch is a `switch` with its state announced; Space toggles it; Tab still stays inside the menu.
- P1b-3: a failed save puts the switch back and says "Couldn't save. Try again."
- P1b-4: with it off, another account (and a signed-out visitor) sees no Remix on your Stack page; with it on, Remix shows. You never see Remix on your own Stack (unchanged).
- P1b-5 (server): with it off, another account publishing a remix of your Stack (`publish_draft` from a draft with `remixed_from`, and the older `save_stack` with `p_forked_from`) publishes their Stack with no `forked_from_id`; your remix count doesn't move and you get no Remix notification. With it on, the remix is recorded, counted and notified.
- P1b-6 (server): another account and a signed-out request can't change your setting.
- P1b-7: the migration applies to the test database (every profile on), its rollback removes the column, grant and trigger, and it applies again.
- P1a's checks keep passing (the menu's PRIVACY group now has two rows; Tab still stays inside).

**Status: P1b delivered Dec 1.** Migration `20261208000000_allow_remix` applied to production Dec 1 (with the go-ahead, after a read-only preflight), then PR #87 merged and deployed (`docs/profile-v2-p1b-release.md`).

- Migration `20261208000000_allow_remix.sql` and its rollback; upgrade, rollback and two re-applies on the test database. `allow_remix.test.sql` passes, and fails with the trigger dropped (2 links, counts and notifications).
- The menu's switch (`ProfileMenu.tsx`), the Stack page's Remix hidden when off (`DetailScreen.tsx`), and the setting read tolerantly (`fetchProfile`, `fetchStack`): the new app on the database before the migration passed all of P1a.
- Full set on the final code, with production's PostgREST (14.5): profile-menu 16/16, allow_remix (database), back 15/15, published 9/9, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, share-update 4/4, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the 4 guard and unit tests and the other 7 database tests. Build, tsc and eslint (0 errors, 3 earlier warnings).
- Review fixes (PR #87): (1) a remix save that finished after Log out put the old profile back as the signed-in one (+ then opened the editor); the menu now ignores a save that finishes after Log out, a change of account or the menu going away. (2) "Couldn't save. Try again." was a toast under the open menu's backdrop; while the menu is open it now shows inside it (role alert), under the Privacy group. New check P1b-8 (save held, Log out, released: stays signed out) and P1b-3 now checks the message is on top and in the window, not just present; both failed before the fixes and pass now. profile-menu 17/17. The full set wasn't re-run for these fixes.
- Not run: real phones.

### P2 + P3 — Tabs and Connect

**Outcome:** five owner tabs (Stacks, Saved, Reposts, Drafts, Connect), reachable by arrows/scroll, with Connect showing actual profile links and Edit links. Deliver the tab shell and Connect together so no new tab is a dead end. Existing Stacks/Saved/Reposts/Drafts keep working while their tiles change later.

**Checks:** AC-2.1–2.3 and AC-3.1–3.2 for implemented data sources; no Drafts count, tapped tab visible, overflow arrows at both edges, Reduce Motion, tab switch ends modes/closes menus/clears query. Use validated existing URLs and safe external-link behavior. Connect disappears for visitors with no links.

**Decisions (Dec 1):** six owner tabs, with **Buckets** back as a clearly labelled "coming soon" tab (owner only; decision 9 amended). The ▾ on Stacks and Drafts comes with their menus (P5b, P8), so no control shows before it works. Connect replaces the header's Connect ▾ on your own profile; a visitor's profile keeps Connect ▾ until P9.

**Trace (Dec 1, at `35c7290`).** `ProfileScreen` has four underlined text tabs (Stacks, Saved, Reposts, "Drafts · N") with `?tab=mine|saved|reposts|drafts`. The header's `ConnectMenu` (`ProfileHead.tsx`) builds the links from the featured link and `socialLinks()` (`lib/socials.ts`: X, Instagram, TikTok, Facebook, YouTube, email) and opens Edit links (`EditProfileSheet` mode "links"). `UserScreen` (visitors) uses the same `ConnectMenu`.

**Checks (written before coding):**

- P2-1 (AC-2.1, AC-1.1 completed): your tabs read Stacks, Buckets, Saved, Reposts, Drafts, Connect; Drafts has no number; the bar is a pill (2 px ink border) whose selected tab is a dark pill with light text, tabs 30 px tall. The header has no Connect ▾ (nor Edit profile or a share arrow).
- P2-2 (AC-2.2): at 390 px the bar overflows: its right end fades with a › arrow; tapping › slides the row about 60% of its width and a ‹ appears on the left; ‹ slides back. With Reduce Motion it jumps.
- P2-3 (AC-2.3): tapping Connect (partly hidden) selects it and slides it fully into view; the same for a tab hidden on the left.
- P2-4: each tab shows its content: Stacks, Saved, Reposts and Drafts as before; Buckets says buckets are coming soon (no fake data). `?tab=buckets` and `?tab=connect` open those tabs. The bottom navigation doesn't move on any tab (AC-1.4).
- P3-1 (AC-3.1): Connect lists every link from Edit links (website, socials, email) in a card: icon tile, name, handle or address, ↗. Web links open in a new tab (`noopener`); email opens mail. Edit links below opens the existing Edit links sheet. No Message button.
- P3-2 (AC-3.2, owner part): with no links, Connect says "No links yet" and shows Edit links. (A visitor's Connect is P9's.)
- P3-3: adding a link in Edit links shows it in Connect straight away.
- P2-5: at 320, 390, 430 px and a 1280 px desktop, nothing scrolls sideways outside the bar; on the desktop all six tabs fit with no arrows (Q12).
- P2-6: the tabs work by keyboard (Tab to a tab, Enter selects it and brings it into view); the arrows have labels.
- Someone else's profile is unchanged (P9): its tabs and Connect ▾ still work. P1a/P1b checks keep passing.

**Status: P2 + P3 delivered Dec 1 (PR #88).** Back fix in a follow-up PR (below).

- Reused: `ProfileHero`, the links from Connect ▾ (now `profileLinks()` in `ProfileHead.tsx`, shared by both), `socialLinks()`, `EditProfileSheet` mode "links", and the existing Stacks/Saved/Reposts/Drafts panels unchanged.
- Added: `ProfileTabs.tsx` (the pill bar with ‹ ›, `ConnectTab`, `BucketsSoon`) and its CSS; six tabs with `?tab=buckets|connect`; the header's Connect ▾ removed on your own profile; Drafts lost its count. Removed the unused `.tabBar` style.
- **Desktop deviation (P2-5):** the app is one 440 px column on a desktop too, so the six tabs overflow there just as on a phone (› shows). Q12's arrow-free desktop bar comes with its design pass, when the column widens.
- Checks: `profile-tabs.e2e.mjs` 11/11 (P2-1…P2-6, P2-2b Reduce Motion, P3-1…P3-3, V visitor). Before the change it failed at the start (no tab bar). `profile-menu.e2e.mjs` 17/17 (P1a-1 now expects no Connect ▾, and failed on the old build for that reason). Screens checked at 320, 390, 430 and 1280 px against screenshots 01, 20 and 23.
- Full set on the final code (`1a0666a`), with production's PostgREST (14.5): profile-tabs 11/11, profile-menu 17/17, back 15/15, published 9/9, share-update 4/4, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, explore 22/22, sign-in 79/79 (with the fake Google stand-in), the 4 guard and unit tests and the 8 database tests. Build, tsc and eslint clean (0 errors).
- Phone feedback (Dec 1, on the preview): › left a large gap after Connect, and ‹ one before Stacks. Not reproducible in Chromium (it already stopped flush). Fix: the row now scrolls to an exact position, clamped to its ends (centring a tapped tab is computed, not `scrollIntoView`), with `overscroll-behavior-x: contain`. P2-2 and P2-3 now also check there is no gap at either end; profile-tabs 11/11. These checks passed before the fix too (Chromium), so only a phone can confirm it.
- **Back fix (Dec 1, after phone testing):** Back from Edit links went to the feed instead of closing the sheet on Connect. The sheet (Edit profile and Edit links) now uses the new `useBackClose`. The tab is kept in the address (`?tab=`, replaced, not added), so Back from a Stack opened in Saved returns to Saved, and switching tabs adds no Back steps. New check P2-7 (five Back traces) failed on the old build (Back from Edit links: the feed; from a Stack: Stacks) and passes now. profile-tabs 12/12, profile-menu 17/17, back 15/15, drafts 32/32.
- Not run: real phones (steps in `docs/phone-testing-checklist.md` §8).

### P3b — Edit links redesign (handoff Dec 1)

**Source:** `project/party-mode/profile-v2/edit-links-handoff/` (README, prototype, screenshots 1–6). It replaces the first P3b build (a Links chip row with ✕), which the user rejected after trying the preview: "I can't add multiple custom links."

**Outcome:** Edit links is a full-height sheet: Cancel · **Edit links** · Save.
- One **LINKS** card that looks like the Connect tab: Instagram, TikTok, X, YouTube, Facebook, Email, then custom links in the order added.
  - Social rows have an "@" and a `username` placeholder; a pasted profile link becomes the handle when the field loses focus.
  - Custom rows have an editable heading (up to 40 characters, starting as the type name) and an address; deleting the address removes the link on Save. No ✕.
  - Empty rows are greyed and never show on Connect.
- An **ADD A LINK** box: a type dropdown (only unused types; Website first when free) and "Paste the link". Typing guesses the type (Substack → Newsletter and so on) until you pick one yourself. **＋ Add** (yellow when the address looks like one, or Enter) appends the row and moves to the next free type. When all six types are used it says "You've added one of each link type."
- **Save** checks the email and every custom address, shows errors under the rows with the toast "Check the highlighted links", and saves nothing. Otherwise it saves socials as handles and addresses without `https://` or a trailing `/`, closes, and toasts "Links updated". **Cancel** discards. Back is Cancel (Back rule 1).
- Connect (and a visitor's Connect ▾): socials in the new order, Email, then custom links under their headings.

**Data:** `profiles.links jsonb`, an ordered list of `{type, heading, url}`, at most one per type. The migration copies an existing single custom link into it (type from its label, else Website; heading = its label) and keeps the old columns. The database checks the types, one per type, a heading of 1–40 characters, and the address (a web address, no spaces, no other scheme, at most 2,048 characters). Only the owner can change it.

**Checks (written before coding; EL-1 to EL-8 are the handoff's acceptance checks):**

- EL-1: Edit links shows one LINKS card in the order Instagram, TikTok, X, YouTube, Facebook, Email, then custom links; filled rows look like Connect rows.
- EL-2: paste `https://x.com/you_stacks` into X and leave the field: it shows `@you_stacks`.
- EL-3: type `you.substack.com` in the add box: the dropdown switches to Newsletter. ＋ Add: a Newsletter row appears, the field clears, and Newsletter is gone from the dropdown.
- EL-4: pick Shop, paste `etsy.com/shop/you`, press Enter: a Shop row appears.
- EL-5: rename Newsletter to "The Sunday Stack" and clear Website's address. Save: Connect shows The Sunday Stack and Shop and no Website, and the toast says "Links updated".
- EL-6: `not-an-email` as the email, Save: an inline error and the toast "Check the highlighted links"; nothing is saved.
- EL-7: with all six types added, the add box is replaced by "You've added one of each link type."
- EL-8: Cancel after edits: Connect is unchanged. Back does the same (and stays on Connect).
- EL-9: a bad address in the add box shows "Paste a web address, like yoursite.com" and adds nothing.
- EL-10 (database): the check refuses a seventh link, a repeated type, an unknown type, `javascript:`, spaces, a heading over 40 characters or empty, a URL over 2,048 characters, extra fields and non-lists. Another account and a signed-out request can't change someone's links. The migration copies an old single link (and skips one it can't copy); upgrade, rollback and re-apply.
- EL-11: a visitor's Connect ▾ shows the custom headings. The P2/P3 checks (with P3-1's new order) and P2-7's Back paths keep passing.
- The new app on the database before the migration: profiles and Connect show as before (the old single link included); only saving custom links fails.

**Status: P3b redesign delivered Dec 1.** Migration `20261209000000_profile_links` applied to production (with the go-ahead, after a read-only preflight; the one old link copied), then PR #90 merged (`docs/profile-v2-p3b-release.md`).

- Reused: `useBackClose` (Back is Cancel), `SOCIAL_FIELDS` (reordered, with the handoff's tile colours), `SocialIcon` glyphs, `socialLinks()`, `profileLinks()` and the Connect card (shared `LinkTile`), `fetchProfile`, `useToast`.
- Added: `EditLinksSheet.tsx` and `EditLinks.module.css`; `LINK_TYPES`, `profileLinkList()`, `linkAddressOk()`, `cleanLinkAddress()`, `guessLinkType()` and `toHandle()` in `lib/socials.ts`; the migration, its rollback and two database tests. Edit profile lost its links mode (it was only reachable from Connect).
- Removed from the first P3b build: the chip row, ✕ buttons and `kind`-only list.
- Changed: toasts sit above sheets (z-index 45), so "Check the highlighted links" shows over Edit links. The rows use the Connect card's sizes (name 14.5, handle 12.5; decided Dec 1: sizes match the theme, no iPhone-only override).
- Found while testing before the migration: the old single link's `https://` counted as a change, so a socials-only save also wrote links and failed. Addresses now load as stored.
- Checks run: `profile-tabs.e2e.mjs` 22/22 (EL-1 to EL-9, EL-11, and EL-8's Back; P3-1 now in the new order). The new app on the database before the migration (probe): the old link shows, socials save, a custom-link change fails with the message. Database: the copy test, `profile_links.test.sql` (fails with the check dropped), upgrade, rollback and two re-applies. Screens at 390 px compared with handoff screenshots 1–6.
- **Review fixes (PR #90, Dec 1):** (1) a pasted profile link took its last path part, so `instagram.com/you/?igsh=…` became `igsh=…`; handles now come from the first path part, ignoring the query and fragment, and Facebook `profile.php?id=` links are kept (and linked) whole. (2) Save and the migration dropped an explicit `http://` and could cut a `/` from a query or fragment; only `https://` is dropped now, and a trailing `/` only when there's no query or fragment. (3) A save that finished after the sheet had gone, Log out or a change of account still set the viewer, closed (a history step) and toasted, signing the old account back in on that page; it's ignored now (the ProfileMenu owner pattern). (4) Focus starts on Cancel, Tab and Shift+Tab stay inside, Escape cancels, and focus returns to Edit links (the AuthSheet/ProfileMenu pattern).
- New checks EL-12 (handles), EL-13 (destinations), EL-14 (focus), EL-15 (save held past closing and Log out: stays logged out, no toast, no navigation). All four failed on the build before the fixes and pass after: `profile-tabs.e2e.mjs` 26/26, `profile-menu.e2e.mjs` 17/17. The copy test gained a query-and-fragment link, an explicit `http://` and a `/` inside a query; it failed on the earlier migration and passes now, with `profile_links.test.sql`, on a fresh test database.
- Full set: started on `eaaf3f2` (before the review fixes) and stopped after 12 suites, all passing, to rebuild for the fixes; not re-run, as agreed.
- **Strict Mode fix (PR #90 review, Dec 1):** in development, React Strict Mode runs each effect's setup, cleanup and setup again. The sheet's unmount cleanup cleared its owner guard, and nothing set it again, so every save there counted as stale: the save reached the database, but the sheet stayed open with no toast. The production build runs effects once, so the production-build tests didn't see it. The guard is now set in an effect's setup and cleared in its cleanup, keyed on the account id, so Log out, another account and unmount still clear it. New check EL-16 (`edit-links-strict.e2e.mjs`, run against `next dev`; it refuses a production server) failed before the fix (`closed: false`, no toast, the links saved) and passes after. On the rebuilt production app: `profile-tabs.e2e.mjs` 26/26, with the delayed-save EL-15. Strict Mode stays on (Next's default for the app router).
- Not run: real phones.

### P4a — Profile tiles and list rows for existing data

**Outcome:** Stacks, Saved, Reposts and draft previews use the same two-up visual language; 3–4 columns on wider screens. Match screenshots 01, 04, 14, 21 and 22. Reuse/extend GridCard when it fits; introduce only the profile variants actually used. Keep feed-card layout scoped separately. Repost tiles omit the note in this surface without deleting stored repost notes or changing Following.

**Checks:** AC-4.1–4.2 for existing records, untitled/city-only drafts, legacy lines and safe link/tag text. Three preview lines, bounded/wrapping titles, badges and stable routes. Check 320/390/430 and desktop, loading, genuine empty states and failed reads without falsely showing empty data.

**Decisions (Dec 1):** draft tiles exactly as designed, with no Delete on the tile (deleting a draft stays in Manage stacks until P6/P7 and P10). Saved keeps today's unsave and re-save, now through the tile's bookmark button (P12 adds removal with "Removed from Saved"). The app is one 440 px column, so tiles stay two per row on a desktop too (as with the tab bar). List rows (screenshot 04) arrive with Show as list (P5b); the Pinned badge shows the existing featured Stack until P5a's pins.

**Checks (written before coding):**
- T-1: Stacks, Saved, Reposts and Drafts show two square tiles per row (14 px gap): radius 20, 2 px ink border, 4 px shadow, a 46 px theme band with the emoji, the title (2 lines at most), the first 3 lines in mono with pink numbers, then "N lines" and the meta.
- T-2: the meta is the first-published date ("Nov 24") on your Public Stacks, "🔒 Private" or "🔗 Invite Only" in pink on the others, the maker's @handle on Saved and Reposts, and "Edited 2h ago" on drafts. The featured Stack shows "📌 Pinned"; drafts show a dashed "Draft"; Saved shows a bookmark button that unsaves (and re-saves) without opening the Stack. Reposts show no note (stored notes are untouched).
- T-3: tapping a tile opens the Stack (or the draft in the editor); Enter does the same from the keyboard. An untitled draft says "Untitled Stack"; a draft with no lines says "No items yet". Long titles and lines stay inside the tile; link and tag text shows as plain text.
- T-4: empty tabs say so ("Nothing saved yet." and so on); a tab whose read failed says "Couldn't load …" with Try again, never the empty message.
- T-5: 320, 390, 430 px and a desktop: two per row, nothing spills sideways; screens compared with screenshots 01, 14, 21 and 22.

**Status: P4a built Dec 1 (PR #92).** Phone check passed (the user, on the preview). No full set: since the last full run (`cb98a30`) the code changed only in the profile, the tile (also on visitors' profiles) and the draft list (also Manage stacks), with no database change; on `883fc15` the suites that open those screens passed: profile-tabs 38/38, drafts 32/32, edit-publish 14/14, picks 45/45, cards 22/22, links 9/9, published 9/9, share-update 4/4 (profile-menu 17/17 and back 15/15 on the previous build, which differed only in tile CSS). `Tile`/`GridCard` restyled to the spec and used on all four tabs; strict reads on your profile ("Couldn't load … Try again"); draft tiles from the already-fetched content (theme, first 3 lines); tiles grow to fit under 360 px (a square was too small for the title, lines and footer). `profile-tabs.e2e.mjs` 38/38 (T-1 to T-5; T-5's whole-title check failed on the build before that fix), drafts 32/32 (2c now deletes in Manage stacks), profile-menu 17/17, back 15/15.

### P4b — Removed

Buckets are removed for now (decided Nov 30; decision 9). There is nothing to build here.

### P5a — Three Public pins and correct profile order

**Outcome:** owner pins up to three eligible Stacks; all profile views show those first in their saved order, then first-published date descending. Migrate the existing owned, published, Public featured Stack to pin 1. Clear its caption from the UI. Keep historical fields until replacement readers/writers are traced.

**Required integrity:** derive owner from session; validate Stack ownership/Public status and uniqueness on the server. Enforce maximum three atomically under concurrent pins (serialize per owner or equivalent). Automatically remove a pin atomically on deletion or every Public→non-Public write path, including edit publishing and older callable APIs. Reject unauthorized pin/reorder writes. New pins append. Restrict legacy featured/manual-order writers so stale clients cannot restore a fourth or non-Public pin or alter the new ordering.

**Checks:** AC-5.1, AC-6.2/6.2b; concurrent fourth pins, duplicate/retried requests, cross-owner IDs, featured backfill with null/deleted/private data, visibility change through Stack sheet and editor, Public return does not repin, edit leaves published dates intact. Profile-only sorting must not change For you, Following/repost or Explore ordering. Migration/rollback and database-before-app order are documented when required.

**Decisions (Dec 1):** server and ordering now; the Pin to top / Unpin / Move controls arrive with P6's hold menu (no pin buttons in P5a). Pins live in a new `profile_pins` table (owner, Stack, position 1–3), written only through owner-checked functions; the featured Stack's caption is shown nowhere (`pinned_stack_id`, `pin_note` and `profile_position` are kept as history, no longer written or read for order). Unpinned Stacks sort by first-published date, newest first, then id.

**Checks (written before coding):**
- PIN-1 (AC-5.1): every profile view (yours, Public list; someone else's) shows pins first in their saved order, then the rest newest first by first-published date. A newly published Stack lands right after the pins; editing and republishing an older one keeps its place and its published date. For you, Following and Explore order is unchanged.
- PIN-2 (featured → pin 1): an owned, published, Public featured Stack becomes pin 1. A missing, deleted, Private, Invite Only, unpublished or someone else's featured Stack makes no pin. The old columns are kept; the caption appears nowhere.
- PIN-3 (pin): only your own published Public Stacks; a 4th is refused with "You can pin up to 3. Unpin one first."; pinning again is a no-op that keeps its place; someone else's, Private, Invite Only, draft or unknown ids are refused alike; signed out is refused. Concurrent pins never make a 4th. New pins go to the end.
- PIN-4 (unpin, order): unpinning closes the gap; a new order must list exactly your current pins (no extras, missing or repeated ids, nobody else's).
- PIN-5 (auto-unpin, AC-6.2b): making a pinned Stack Private or Invite Only (Stack sheet, editor publish, any update), unpublishing or deleting it removes the pin and closes the gap; making it Public again doesn't re-pin. A pin racing a visibility change can't leave a non-Public pin.
- PIN-6 (old writers): no direct writes to pins; the old featured columns and `set_stack_order` are refused, so a stale app can't add a 4th or non-Public pin or change the order.
- PIN-7: "📌 Pinned" shows on pinned tiles and rows (yours and visitors'), never in Private & Invite Only. Release: database first (the app reads pins); rollback documented.
- PIN-5b (PR #95 review): automatic unpinning and closing the gap take the same per-owner lock as pin, unpin and reorder, and every path locks the Stack before the owner, so places stay 1, 2, 3 under concurrent changes without deadlocks. Races: pinned A made Private while C is pinned (both orders), a pinned Stack deleted while another is pinned, a reorder while a pin is made Private; after each, another eligible Stack still pins.
- PIN-5c (PR #95 review 2): deleting a pinned Stack takes the owner lock before its pin row (a BEFORE DELETE trigger; the cascade used to lock the pin row first, the reverse of unpin and reorder). Deterministic races: deletion vs unpin, vs reorder, and vs another pinned Stack's deletion; no deadlock, consecutive places, and another Stack still pins.
- PIN-8 (PR #95 review): pins that can't be read on your profile show "Couldn't load your stacks." (never the list without its pins); someone else's profile shows its Stacks by date (logged); no pins table yet (before the migration) means no pins.

**Status: P5a built Dec 1 (branch `p5a-pins`); production migration applied and verified Dec 1 with the owner's go-ahead (0 pins: no featured Stacks; steps and results: `docs/profile-v2-p5a-release.md`); app merge after the phone check.** Database: `profile_pins.test.sql` passes (and fails with the auto-unpin trigger removed), `profile_pins_copy.test.sql` passes (it found the copy's ON CONFLICT can't be used with the deferred place rule; fixed), `profile_pins_concurrency.sh` passes (and fails with the Stack lock removed), re-apply and rollback → re-apply clean. App: profile-pins 3/3 (0/3 on the build before), profile-tabs 47/47, profile-menu 17/17, cards 22, share-update 4/4 (V9-4a now expects the date order), published 9/9, edit-publish 14/14, publish-checks 18/18, publish-feedback 9/9, drafts 32/32, back 15/15. Full set after the phone check (a data change). **Review fixes:** (1) pin races: the concurrency test's new races 4, 5 and 7 failed on the earlier migration (places 1, 3, then "duplicate key" on the next pin) and pass now; race 6 (reorder) passes on both; all seven pass three runs in a row with no deadlock; `profile_pins.test.sql` and the copy test pass on fresh databases; re-apply, rollback and re-apply clean. (2) PIN-8 stopped the run on the earlier build (no Couldn't load) and passes now: profile-pins 4/4. **Review 2 (lock order on deletion):** races 8–10 deadlocked on the earlier migration (deletion vs unpin, vs reorder, vs another deletion: "deadlock detected") and pass now; all ten races pass three runs in a row; `profile_pins.test.sql` and the copy test pass on fresh databases; re-apply, rollback (now also drops the delete trigger) and re-apply clean. profile-pins 5/5 (new PIN-9: pin 1 deleted from its Stack page), profile-tabs 47/47 (its pinned Stack's account cleanup cascades through the trigger). Earlier review's affected suites on 6e16748: profile-tabs 47/47, profile-menu 17/17, cards 22, share-update 4/4, published 9/9, edit-publish 14/14, publish-checks 18/18, drafts 32/32, back 15/15. **Final pass (Dec 2):** full set on `8dcfb99` with production's PostgREST (14.5), all passing: build-typing 16/16, drafts 32/32, location 11/11, reorder 13/13, publish-feedback 9/9, edit-publish 14/14, finalize-preview 12/12, settings-panels 14/14, picks 45/45, finalize 23/23, share-update 4/4, published 9/9, back 16/16, profile-menu 17/17, profile-tabs 47/47, profile-pins 5/5, publish-checks 18/18, links 9/9, cards 22, explore 22, sign-in 79/79, the 4 guard and unit tests, and the database tests (profile_pins, the pin races, share_update_retired and 7 others). The first run found two tests still expecting the old profile (finalize's Invite Only Stack in the Public list; share_update_retired calling the retired set_stack_order), updated, and an older Back bug: without the Navigation API, closing a sheet or menu with Back reset the app's own history list, so a Stack page's Back went to the feed. Fixed in AppProviders (a Back that stays on the page doesn't count); new B-13 failed before and passes.

### P5b — Stacks dropdown and layout preference

**Outcome:** Public by default; Private & Invite Only switches only the owner's list. Dropdown supplies list/grid and, when P7 is ready, Select. Preserve functioning management actions until P10 closes their replacement path.

**Checks:** AC-5.2–5.3 and AC-10.4. Counts match the visibility list, no visibility mutation on layout/filter change, preference per device and tab (scope stored preference to signed-in account to avoid accidental cross-account carryover). Apply the current Invite Only name and link-access explanation. Public pin controls never appear on Private/Invite Only tiles.

**Built together with P8's Drafts ▾ (list/grid) and P12 (search, Saved unsave). Decisions (Dec 1):** Select stacks/drafts arrives with P7, so the menus have no Select row yet (no dead rows). "All stacks · Manage · Reorder" goes now, as designed: Reorder is replaced by P5a's pins; Manage stacks stays reachable by address (`/settings/stacks`) and is replaced by P6/P7 and retired in P10. Saved's bookmark removes the tile with "Removed from Saved" (it comes back, with the error toast, if the save fails); the filter box is replaced by the search box. The hold hints wait for P6 (the hold menu doesn't exist yet). Lists are read whole (no page limit), so search never misses a record that wasn't loaded.

**Checks (written before coding):**
- M-1: the selected Stacks and Drafts tabs show ▾; tapping the selected one opens its menu (▾ turns), tapping it again, tapping outside, Escape, Back or switching tabs closes it. A menu is a 250 px popover under the tab bar (radius 20, 2 px ink border, 4 px shadow).
- M-2: Stacks ▾ lists 🌐 Public (count, ✓) · 🔒 Private & Invite Only (count) · divider · Show as list (or grid). No Reorder, Manage or Select row. Counts match the lists, including a visibility changed in this session.
- M-3: choosing Private & Invite Only shows only your Private and Invite Only Stacks, renames the tab "🔒 Private", and shows the note "🔒 Only you see this list. Invite Only stacks open for anyone with the link." Choosing Public goes back. Switching lists changes no Stack's visibility.
- M-4: Show as list shows rows (42 px theme square, title, "N lines · date" or the pink visibility, 📌 Pinned tag); Show as grid goes back. Stacks and Drafts each remember their own choice on this device for this account (after a reload too); another account on the same device starts on grid. Drafts ▾ has only Show as list / grid. Rows open like tiles (tap, Enter).
- S-1: with 7 or more Stacks in the list on screen (Public, or Private & Invite Only), a "Search your stacks" box shows above them; with 6 or fewer it doesn't. Typing matches titles and lines; ✕ clears; no match says "Nothing matches “…”." Switching tabs or lists clears it.
- S-2: Saved with 7 or more shows "Search saved stacks" the same way. Tapping a bookmark removes the tile at once and toasts "Removed from Saved"; at 6 the search box goes. A failed unsave brings the tile back.
- Drafts empty text: "No drafts. Anything you start and leave lands here."
- U-1 (PR #93 review): the chosen list is in the address (`?list=private`), replaced, not added: Private → Stack → Back and a refresh show the Private list, with no extra Back step.
- U-2 (PR #93 review): the search is in the address (`?q=`), replaced on each change: search → Stack → Back and a refresh keep the query and results (Stacks and Saved); switching tabs or lists still clears it.
- D-1 (PR #93 review): with the header gone, Drafts ▾ › Delete drafts opens Manage stacks › Drafts (until P6/P7); a draft deletes there and Back returns to Profile › Drafts without it.

**Status: menus, list view and search built Dec 1 (branch `menus-search`).** Phone check pending. No full set: no database change; the code changed only in the profile, the tile (also on visitors' profiles) and the engagement store. On `ecae5d5`: profile-tabs 44/44 (M-1 to M-4, S-1, S-2 new; T-2 updated for the private list and the tile leaving Saved), profile-menu 17/17, back 15/15, drafts 32/32, cards 22/22, published 9/9, edit-publish 14/14, picks 45/45, share-update 4/4, links 9/9. Stacks ▾ is about 290 px wide (250 in the design), so "Private & Invite Only" stays on one line. **Review fixes:** list and search kept in the address, and Drafts ▾ › Delete drafts (U-1, U-2, D-1; the old build has neither, so they fail there by construction). profile-tabs 47/47, back 15/15, profile-menu 17/17, drafts 32/32, build-typing 16/16 (the iPhone Return check V2-10c unchanged).

### P6 — Tile actions and pinned-only Move

**Outcome:** long-press/right-click/keyboard ⋯ opens Move, Pin to top/Unpin, Share and confirmed Delete; only pins can move. Pair the menu with the P5a writes. Ship accessible reorder in the same slice, reusing create-flow gesture lessons without importing editor state/history into profile code.

**Checks:** AC-6.1–6.5 and AC-11.1–11.2. Hold 450ms, >8px scroll cancellation, release never opens tile; Menu/Shift+F10, focus return and Space/Enter; cancellation, pointer/touch cancellation, unmount and queued-frame cleanup; max-three message. Save pin order on Done, restore persisted order on failure, and preserve stable IDs. Private Share uses existing privacy sheet. Single delete is confirmed and owner-authorized, keeps other users' pick snapshots and does not resurrect after stale saves.

**Checks (written before coding):**
- H-1 (AC-6.1): holding one of your Stacks for 450 ms opens its sheet (theme square, title, "📌 Pinned · Nov 24", the date, or 🔒 Private / 🔗 Invite Only); moving more than 8 px first is a scroll and opens nothing; letting go after the hold doesn't open the Stack; right-click opens the sheet; a tap still opens the Stack. Grid and list.
- H-2: a pinned Stack's sheet: Move, Unpin, Share, Delete stack. An unpinned Public one: Move faded with "Only pinned stacks can be moved. The rest go by date." (does nothing), Pin to top "Up to 3 pinned stacks". Private and Invite Only: no Pin row (AC-6.2b). Cancel, the backdrop, Escape and Back close it; focus returns to the tile.
- H-3 (AC-6.2): Pin to top: "Pinned to the top of your profile", and it joins the end of the pins; Unpin: "Unpinned"; a 4th: "You can pin up to 3. Unpin one first." (nothing changes).
- H-4 (AC-6.3): Move: a yellow "↕ Drag pinned stacks to reorder" bar with Done; pinned tiles wiggle, the rest fade to 40% and do nothing when tapped; search hides. Dragging a pinned tile onto another swaps their places; arrow keys move a focused pinned tile (announced). Done saves ("Pinned order saved") and the order survives a refresh; a failed save puts the saved order back with a message. Back or switching tabs or lists leaves Move mode without saving, with no extra Back step.
- H-5 (AC-6.4): Share opens the share sheet; on a Private Stack, the privacy sheet with "This stack is private. Make it public or invite only to share it."
- H-6 (AC-6.5): Delete stack → "Delete “{title}”?" with "This removes it from your profile, feeds and search, and shared links stop working. This can't be undone." → Delete stack: it disappears (a pinned one leaves the pins), "Stack deleted", its link shows the unavailable page, others' copies of its picks stay; a refresh that comes back with old data doesn't bring it back. Cancel keeps it. Owner-only (the existing row rules).
- H-7 (AC-11.1–11.2): Tab to a tile: a pink ring and a ⋯ ("More actions for {title}"); Tab onto ⋯ and Enter opens the sheet; Shift+F10 and the Menu key open it; Enter and Space open the Stack. The ⋯ never shows for a mouse or touch.
- H-8: the hint "Press and hold a stack for Move, Pin, Share, Delete" under your Stacks. Only your own Stacks tab gets the hold; Saved, Reposts and other people's profiles are unchanged. Gestures end cleanly on cancel, unmount and a hidden page (no late opens).

**Status: P6 built Dec 2 (branch `p6-hold-menu`).** Phone check passed (the user, Dec 2, on the preview); full set before merging (a navigation and saving change). No database change (uses P5a's functions and the existing delete). `profile-hold.e2e.mjs` 8/8 (H-1 to H-8, with a real touch hold and a touch scroll through the browser's devtools interface; the old build has no hold, so it fails there by construction); profile-tabs 47/47 (T-1 and M-4 now skip the tile's new keyboard ⋯), profile-pins 5/5, profile-menu 17/17, back 16/16, cards 22, drafts 32/32, published 9/9, share-update 4/4. Found while testing: the sheet first focused its faded Move row (a ring after a touch); it now focuses the sheet itself and Tab skips the faded row. **Review fix (PR #96):** a pin-order save still on its way when its Move session ended (Back) used that session's close on the next one: it closed the newer session, stepped its history back, set the arrangement from the old save and toasted. Saves now belong to the session that started them (a session number); a late answer only refreshes the list after a success. New H-4b (save held, Back, a new session, then the old answer released, as a success and as a failure) failed on the earlier build (newer session closed, history index 6 → 5, toast) and passes now: profile-hold 9/9, back 16/16. **Final pass (Dec 2):** full set on `a8141c9` with production's PostgREST (14.5), all passing: build-typing 16/16, drafts 32/32, location 11/11, reorder 13/13, publish-feedback 9/9, edit-publish 14/14, finalize-preview 12/12, settings-panels 14/14, picks 45/45, finalize 23/23, share-update 4/4, published 9/9, back 16/16, profile-menu 17/17, profile-tabs 47/47, profile-pins 5/5, profile-hold 9/9, publish-checks 18/18, links 9/9, cards 22, explore 22, sign-in 79/79, the 4 guard and unit tests, and the 11 database tests (pin races included).

### P8 — Draft cards and deliberate Build entry

**Outcome:** Drafts dropdown/list-grid, newest edited first, ordinary Draft badge for new and edit drafts; tap/Edit opens the correct editor at Build. Existing live content is untouched. Expand owner-only summary data for previews only as needed.

**Checks:** AC-8.1–8.3/8.5. ID and content/base-version retained, both old and new drafts, city-only/over-limit content, direct route access denied to second account, edit draft deletion leaves live Stack. Profile entry opens Build, refresh still restores the saved create-flow step. Exit/Back returns to Profile Drafts with the agreed toast; preserve PR #83's final history fix and publish/status protections. Draft Select/delete arrives with P7.

**Checks (written before coding, Dec 2):**
- DR-1 (AC-8.1, 02 §1.8): Drafts shows the same tiles (or rows) with the dashed Draft badge, "Untitled Stack" when untitled and "Edited …", newest edited first; an edit draft of a live Stack is an ordinary draft there. Under them, "Tap a draft to keep editing · press and hold for options" (not while selecting, not when empty).
- DR-2 (AC-8.2, INTEGRATION "Draft entry versus recovery"): tapping a draft saved at Finalize opens the editor at Build with its content, the same draft (id, content, base version kept), at its usual address (`/drafts/{id}`, nothing added). Opening writes nothing; a refresh, or the address typed directly, reopens at the step it has saved. Another account gets no draft by its address.
- DR-3 (AC-8.2): Exit (× or Back) from a tapped draft returns to Drafts with "Draft saved", its tile updated and first, in one Back step (the create flow's history rules, PR #83, unchanged).
- DR-4 (AC-8.5, INTEGRATION "Edit return"): tapping an edit draft opens the editor in edit mode at Build. Leaving unchanged returns to Drafts; leaving changed saves, says "Draft saved" and returns to Drafts with the tile updated; the live Stack is unchanged either way. Edit opened from the Stack page still returns there.
- DR-5 (AC-8.3, 02 §1.8, screenshot 17): press and hold a draft (or right-click, or the keyboard ⋯): a sheet with the draft (its theme, title, "Draft · edited …"), Edit and Delete draft only, and Cancel. Edit opens it as a tap does. Delete draft confirms ("Delete 1 draft?", "Drafts can't be recovered after deleting.") and deletes it ("Draft deleted"; an edit draft's live Stack stays). Back, Cancel, the backdrop and Escape close the sheet without leaving Profile; a hold doesn't also open the draft.
- DR-6 (phone check, Dec 2): Profile › a Stack › Edit › change › Exit (back on the Stack page), then Back to Profile and the Drafts tab: the new edit draft is there without a refresh.
- DR-7 (PR #98 review): a single-draft delete whose answer comes late is ignored once the Drafts tab is gone or the account changed: after leaving the tab (success, failure), after a change of account (failure) and after Log out (success), no toast, no list change and no refresh.

**Status: P8 built Dec 2 (branch `p8-drafts`, no database change).** `profile-drafts.e2e.mjs` 5/5 (DR-1 and DR-2 fail on the old code: no hint, and a tapped Finalize draft opens at Finalize); drafts 32/32, edit-publish 14/14, back 16/16, profile-tabs 47/47 (M-4 now ignores the draft rows' keyboard ⋯), profile-select 7/7, profile-hold 9/9. Phone check passed except DR-6 (an edit left from a Stack page showed in Drafts only after a refresh); fixed: the editor marks Profile stale and Profile reloads once when it next opens. `profile-drafts` 6/6 (DR-6 fails on the earlier commit), edit-publish 14/14 (V8-3 failed once, then passed 3 runs in a row), back 16/16, profile-tabs 47/47, drafts 32/32. PR #98 review: the single-draft delete ignores late answers after leaving the tab, a change of account or Log out (DR-7; without the guard, late toasts in all four cases and reloads after both successful deletes); `profile-drafts` 7/7, drafts 32/32, back 16/16, profile-tabs 47/47, profile-select 7/7, profile-hold 9/9. DR-6 phone recheck passed (owner, Dec 3). Full set on the final code passes: 28 browser and guard suites (profile-drafts 7/7, sign-in 79/79) and 13 database checks with both race scripts; profile-hold's H-2 failed once (it counted the sheets before a backdrop tap had closed it) and now waits for the sheet to go (test-only fix; 9/9 twice).

### P7 — Select and atomic bulk delete

**Outcome:** select Stacks/drafts in the current list, confirm Delete N and remove all or none. Delete replaces nav only during Select and restores it on cancellation, tab change or completion. Capture stable IDs and the expected resource kind for the confirmation; never expand deletion from a stale search at submit time.

**Required integrity:** one server transaction validates every requested ID and ownership before deleting. Mixed-owner, wrong-kind, duplicate, empty, invalid, stale/deleted IDs and permission/constraint failures must have defined, tested behavior without partial success. Use the existing per-Stack delete effects. Delete edit-draft rows only, preserving live targets. Retried requests and lost responses must reconcile without deleting a new/different set. Enforce request size bounds needed for the actual selection flow; never silently truncate Select all to a loaded page.

**Checks:** AC-7.1–7.5/8.4 plus direct authenticated/signed-out/second-account calls, partial failure and lost-response retry. Selection is retained on failure. With a query, all matches including below the fold are selected; no nonmatching records. Changing visibility list or tab ends Select. When a selected Stack becomes inaccessible or changes visibility, revalidate at submit and refresh selection safely.

**Checks (written before coding):**
- SEL-1 (AC-7.1): Stacks ▾ › Select stacks and Drafts ▾ › Select drafts: check circles on the tiles (or rows), a sticky bar Cancel · "Select stacks" (or "N selected") · Select all, and a disabled red "Select stacks to delete" (or "Select drafts to delete") in place of the bottom navigation. Tapping a tile selects it (pink outline) instead of opening it; hold does nothing.
- SEL-2 (AC-7.2, 8.4): "Delete 2 stacks" → "Delete 2 stacks?" with "This removes them from your profile, feeds and search, and shared links stop working. This can't be undone." → both gone, "2 stacks deleted"; drafts: "Delete 1 draft?" / "Drafts can't be recovered after deleting." → gone, "Draft deleted". An edit draft's live Stack stays. Pins of deleted Stacks go.
- SEL-3 (AC-7.3, INTEGRATION): Select all / Deselect all cover the list on screen only (Public, or Private & Invite Only), and with a search, its matches only, including ones below the fold.
- SEL-4 (AC-7.4): Cancel, Back, switching tabs or lists end Select with nothing deleted, the navigation back, and no extra Back step.
- SEL-5 (AC-7.5, Q14): a failed delete deletes nothing, says "Couldn't delete. Try again." and keeps the selection.
- SEL-6 (server): one function per kind (`delete_stacks`, `delete_drafts`) deletes all or nothing in one transaction, owner from the session: empty, too many (over 500), repeated, unknown, someone else's, wrong kind (a draft id as a Stack and the reverse), already deleted, or a Stack no longer in the expected list (Public vs Private & Invite Only) refuses the whole set. Signed out refused. Each confirm carries a request id: repeating it (a lost answer) returns the first result and deletes nothing more; the same id with a different set is refused. Locks keep P5a's order (Stacks, then owner), no deadlocks with pin changes.
- SEL-7: a Stack that was deleted or changed list elsewhere makes the delete refuse; the app then refreshes, drops it from the selection and says so; nothing else is deleted.
- SEL-8 (PR #97 review): deleting all drafts, or the last one, leaves Drafts empty without stranding Select mode: the confirm and Select mode close, the navigation returns, neither overlay leaves a history entry, and a later draft opens normally (Back from the editor returns to Drafts per the create flow's rules).
- SEL-6b (PR #97 review; migration 20261212000000): the functions lock only the caller's own rows. Someone else's call naming the owner's ids neither waits on rows the owner holds nor holds them while it waits on its own (Stacks and drafts); all-or-nothing and retries unchanged.

**Status: P7 built Dec 2 (branch `p7-select-delete`); production migration applied and verified Dec 2 with the owner's go-ahead (no data changed; steps and results: `docs/profile-v2-p7-release.md`); app merge after the phone check and the full set.** Database: `bulk_delete.test.sql` passes; `bulk_delete_concurrency.sh` passes (four races; race 1 fails with the request lock removed: the retry errors although the first call deleted); re-run clean. App: `profile-select.e2e.mjs` 6/6 (SEL-1 to SEL-5, SEL-7, including a lost answer then a retry of the same selection), profile-hold 9/9, profile-tabs 47/47 (M-2, M-4 and D-1 now expect Select stacks / Select drafts in place of the Manage stacks link), profile-pins 5/5, profile-menu 17/17, back 16/16, drafts 32/32, cards 22 (check 6b ran 21 once, as before), published 9/9. Phone check and the full set to come (a data and navigation change).

**Status (Dec 2, PR #97 review fixes):** SEL-8 and SEL-6b added and fail on the old code (a stale Select-mode history entry; someone else's call times out on the owner's lock, and the owner times out while it waits); both pass with the fixes. `profile-select` 7/7, profile-tabs 47/47, back 16/16, profile-hold 9/9; `bulk_delete.test.sql` and `profile_pins.test.sql` pass; `bulk_delete_concurrency.sh` 8 races pass; rollback and re-run clean. Migration 20261212000000 applied and verified Dec 2 with the owner's go-ahead (no data changed). Full set on the final commit passes: 27 browser and guard suites (including profile-select 7/7, sign-in 79/79) and 13 database checks with both race scripts; target-guard and sign-in reran after rebuilding the test database's fixture account.

### P12 — Search, Saved unsave and selection integration

**Outcome:** search appears when the unfiltered current Stacks/Saved list has >6 items, matching title and pick text. Clear or switch tabs resets query. Saved bookmark unsaves without opening the Stack. Local layout preferences are covered in P5b/P8.

**Checks:** AC-10.1–10.4, seven→six after unsaving, zero matches, hidden visitor search, query retained while filtering yields fewer than seven, unsave failure restores tile, stable account-scoped preference. Test search with pagination/limits so a match outside the loaded subset is not silently omitted. Integrate the confirmed Select-all search scope with P7; use actual result IDs, not all owner IDs.

**Status: delivered (P11 check, Dec 3).** Search and Saved unsave shipped with P5b in PR #93 (`profile-tabs` S-1, S-2); Select all on search matches shipped with P7 in PR #97 (`profile-select` SEL-3). Nothing left to build.

### P9 — Visitor profile

**Outcome:** signed-out and other signed-in viewers see Public pinned-first Stacks and Connect, plus Follow and ⋯ Share/Block/Report. Depends on P1–P4a, P5a and the required Report foundation. No owner actions, Reposts tab, Saved or Drafts.

**Checks:** AC-9.1–9.2 and AC-3.2 with owner, signed-out, second and blocked roles. Exercise canonical/legacy profile routes and share images, data readers, counts and metadata. Private titles, pin IDs, draft previews and totals stay private. Follow/sign-in resume, report validation and bilateral Block keep existing behavior.

**Owner's visitor view (Dec 3, replaces screenshots 26–29; `Visitor_Profile.pdf`):** Back left and ⋯ right in the top bar (no wordmark); the photo, then the name with a small pink Follow pill on the right, the handle, the counts (only when the person shows them; off by default, as on your own profile; "1 Stack"), the bio; tabs Stacks and Connect as two equal halves; their Public Stacks in the same tiles, pinned first. No Connect button, Reposts tab, search, ▾ menus, hold sheet or Select. Following looks as it does on the feed. ⋯: Share profile and Block; Report waits for its own step (no Report exists yet). Connect with no links says "No links yet". The bottom navigation's new look is a later change.

**Checks (written before coding, Dec 3):**
- VP-1 (AC-9.1): another account and a signed-out visitor see Back and ⋯ in the top bar; the name with the pink Follow pill beside it; the handle; the bio; tabs Stacks and Connect only (equal halves); only Public Stacks, pinned first ("📌 Pinned") then newest, in the profile tiles; no search, ▾ menus, hold sheet, Select, Reposts or Drafts, even with more than 6 Stacks. A tile opens its Stack; Back returns to the profile.
- VP-2: the counts line shows only when the person has turned on "Show stack and follower counts" (off by default), with the Public count ("1 Stack", "2 Stacks"); Private and Invite Only Stacks, their titles, pins and drafts never reach the page, its share card or its data.
- VP-3: Follow (pink pill) → Following (as on the feed), and back; the follower count follows when counts show; signed out, Follow asks to sign in and then follows; following persists after a reload.
- VP-4 (AC-9.2): ⋯ opens Share profile and Block only; Share profile opens the existing share card (Public count); Block opens the existing confirm and blocks as today (signed out, it asks to sign in first); Back, the backdrop and Escape close the menu.
- VP-5 (AC-3.2): Connect lists the person's links, opening them in a new tab; with no links it says "No links yet" (no Edit links for visitors).
- VP-6: the owner's own profile is unchanged; `/u/{handle}` still forwards to `/{handle}`; an unknown handle is still not found; a blocked or blocking account keeps today's behaviour.
- VP-7 (PR #100 review): an old featured Stack (retired in P5a) since made Private or Invite Only, and its caption, never reach a signed-out visitor or another account: no id, title, caption or featured fields in the page or its data.
- VP-8 (PR #100 review): Share profile and Block close with Back, Escape, the backdrop and Cancel, staying on the profile with no extra history step, focus back on ⋯; blocking goes Home in place of the profile.
- VP-9 (PR #100 review): a Block answer that arrives after the dialog was dismissed with Back changes nothing on screen (no Home, no toast; a newer ⋯ menu stays open; a Stack opened meanwhile stays); the block is kept.

**Status: P9 built Dec 3 (branch `p9-visitor`, no database change).** Also removed: the visitor's share arrow, Connect ▾, Reposts tab and tile save button (and their unused styles); the page no longer reads reposts. "1 Stack" and "1 Follower" for everyone. `profile-visitor.e2e.mjs` 6/6; profile-tabs 47/47 (V, EL-11 and C-2 follow the new view), profile-menu 17/17 (P1a-V now checks ⋯), cards 22, published 9/9, profile-pins 5/5, back 16/16, links 9/9, explore 22. PR #100 review: VP-7 (failed on the earlier build: the old featured Stack's id and caption were in the page data) and VP-8 (Back did not close Share profile) pass; `profile-visitor` 8/8, profile-menu 17/17, profile-tabs 47/47, back 16/16, profile-pins 5/5, published 9/9, cards 22, links 9/9, sign-in 79/79. Updated from main after #99 merged (Dec 3); the one conflict, `.connectMenu` in Profile.module.css, resolved by keeping it removed; then profile-visitor 8/8, cards 22, build-typing 16/16, profile-tabs 47/47. Phone check passed (owner, Dec 3). Next PR (owner, Dec 3): on a Stack opened from the feed, Share then Back goes back to the feed instead of closing the share sheet on the Stack. Block now ignores a late answer once its dialog is dismissed or the account changes (VP-9; without it, the late answer went Home, toasted and closed the newer menu); profile-visitor 9/9, back 16/16. Full set on the final code passes: 29 browser and guard suites (profile-visitor 9/9, sign-in 79/79) and 13 database checks with both race scripts.

### Back closes Share and sign-in sheets (owner phone check and live check, Dec 3)

**Outcome:** Back closes these sheets first, as it does every other sheet: the Share sheet (feed cards, the Stack page, Explore) and the sign-in sheet (any sign-in prompt, such as Follow or Block on a visitor profile). Escape and the backdrop keep working, no history step is left behind, and focus goes back to what opened the sheet.

**Checks (written before coding):**
- BK-1: on a Stack opened from the feed, Share opens the share sheet; Back closes it and stays on the Stack; one more Back returns to the feed. Escape and the backdrop also close it without leaving; focus returns to Share. The same on a feed card's Share (the feed stays).
- BK-2: signed out on someone's profile, Follow (and Block) opens the sign-in sheet; Back closes it and stays on the profile with no extra history step; one more Back leaves the profile. Escape still closes it.
- BK-3: signing in from the sheet (email code) still completes the action (the follow) and leaves no extra history step; Back while Create account is saving keeps the sheet open; the editor's sign-in prompts keep the create flow's Back rules.
- BK-4 (PR #101 review): on profiles whose handles start like the editor's routes (newyork, createlists), Back closes the sign-in sheet on the profile; only /new, /create and /drafts/{id} are the editor.
- BK-5 (PR #101 review): Profile › hold a Stack › Share closes with Back, Escape and the blank space on Profile, no step left, focus on the tile.
- BK-6 (PR #101 review): Manage stacks › Share closes with Back and Escape there, focus on Share.
- BK-7 (PR #101 review): your profile's ⋯ › Share profile keeps focus in the card and closes with Back and Escape on Profile, focus on ⋯ (the menu's own refocus no longer takes focus back to ⋯ while the card is open). (The editor's Published screen keeps its Share as it is: that screen still runs the editor's Back rules.)

**Status: built Dec 3 (branch `back-closes-sheets`, no database change).** Also from the owner (Dec 3): tapping the blank space beside a share preview cancels the share (in BK-1). `back-sheets.e2e.mjs` 3/3; on the earlier build BK-1 failed as reported (the feed's Back left the app, Escape and the blank space didn't close, the Stack's Back went to the feed) and BK-2's Back left the profile. sign-in 79/79, drafts 32/32, profile-visitor 9/9, profile-menu 17/17, back 16/16, cards 22, published 9/9, share-update 4/4, finalize 23/23, edit-publish 14/14, profile-hold 9/9. Phone check passed (owner, Dec 3). Review fixes (BK-4 to BK-7) and the ⋯ menu focus fix; full set on 9f3be7c passes: 30 browser and guard suites (back-sheets 7/7, sign-in 79/79) and 13 database checks with both race scripts.

### Frosted float bottom navigation (owner's spec, Dec 4)

**Outcome:** the bottom bar becomes a translucent cream pill that floats over the page with a 16 px blur (the Dec 3 visitor design's bar; the canvas page Stack App · Party Mode). Same items, order, icons, links, Inbox badge logic, hidden routes and Select-mode replacement. Content scrolls under it; every screen that shows it leaves room so the last item clears it; toasts sit above it.

**Checks (written before coding):**
- NV-1: on Home, Explore, Profile, someone's profile, Inbox, Settings and a follow list the bar floats over the page (absolute, not its own row): a 58 px pill, cream at 74% with a 16 px blur, a 1 px cream border and a soft shadow, 24 px from the sides and at least 22 px (or the safe area) from the bottom; content underneath shows through, and taps beside the pill reach the page.
- NV-2: the items, order, links and icons are unchanged; the current tab is ink on a faint ink tint with an 800-weight label, the others muted with 600; Create stays the yellow square with the ink plus; the Inbox badge is pink with white text and a cream ring.
- NV-3: on each of those screens the last card or row scrolls fully clear of the bar (the scroll area's bottom padding is `calc(110px + safe area)`); hidden routes (the editor, `/new`, `/drafts/…`, a Stack's page) still show no bar.
- NV-4: a toast sits above the bar; Select mode's red Delete bar still takes the bar's place, floating, and deletes.
- NV-5 (PR #104 review): the bar sits below the dropdown-menu layer (z-index 10: above page content at 5 or less, below the feed's menu at 15 and 20, Stacks ▾ and Drafts ▾ at 30, sheets at 40). With Stacks ▾ or Drafts ▾ open, a tap over the bar closes the menu, stays on Profile and leaves no menu history step; then the bar navigates as usual and Select-mode Delete works.

**Status: built Dec 4 (branch `frosted-nav`).** The build kept only the last of the two `backdrop-filter` lines, so the `-webkit-` one goes first (both now survive; Chrome reads only the standard one). `nav-float.e2e.mjs` 4/4; cards 22 (16 now checks the frosted bar), explore 22 (17 centres the category before tapping it: at the bottom it sat under the floating bar, and the tap scrolled further first), back 16/16, profile-tabs 47/47, profile-select 7/7, profile-hold 9/9, profile-visitor 9/9, settings-panels 14/14, profile-menu 17/17, back-sheets 6/6, sign-in 79/79. Phone check passed (owner, Dec 4), with NV-5 (a tap on the bar closes Stacks ▾ and Drafts ▾). Full set on the final code passes: 32 browser and guard suites (nav-float 5/5, sign-in 79/79) and 13 database checks with both race scripts.

### Mobile space and scrolling (owner's request, Dec 4)

**Outcome:** Stack uses as much of each mobile browser's space as it gives (Safari, Chrome, Firefox, Samsung Internet, in-app browsers), and the bottom bar takes you to the top. Planned in three PRs:
1. **Tap-to-top** (this PR): tapping the tab you're on scrolls that screen to the top.
2. **Page scrolling:** Home, Explore, Profile, someone's profile, Inbox, Settings and follow lists scroll as the page (so browser toolbars can collapse); screen headers scroll away with the page (owner, Dec 4); the bar, toasts and sheets are pinned to the screen, and sheets stop the page behind them from scrolling; Back restores your place; safe areas on every side; edge-to-edge cream background; dynamic viewport units with fallbacks. The editor keeps its full-screen layout. This reverses the Nov 29 decision to keep each screen scrolling inside its own box.
3. **The Stack page:** on hold while the owner decides how it should work.

**Review (Dec 4, before coding):** the shell is a fixed 100dvh column (440 px, overflow hidden) and every screen scrolls inside its own box, so the page never scrolls (measured on six screens at 320 px, Pixel 7 and iPhone landscape): mobile browser toolbars never collapse. Sheets, scrims, toasts and the bar are placed inside that shell; the feed and Explore restore their box's scroll on Back; left and right safe areas are unused; iPhone landscape shows 294 px of grey beside the column; no horizontal overflow found; nothing handles the keyboard (the editor's own layout does). Only Chromium is available here: phone sizes and landscape can be emulated, but not real Safari, Firefox, Samsung Internet, in-app browsers, collapsing toolbars or the keyboard; those are phone checks.

**Decisions (Dec 4):** tapping the current tab when already at the top does nothing; tapping Profile on another profile tab (Drafts, Saved…) scrolls to the top and stays on that tab; the Android keyboard setting is unchanged for now.

**Checks for PR 1 (written before coding):**
- TT-1: scrolled down on Home, tapping Home scrolls the feed to the top (smoothly, or at once with Reduce Motion), stays on Home and adds no history step; the same for Explore, Profile (on Stacks and on Drafts, which stays selected) and Inbox.
- TT-2: tapping Home when already at the top changes nothing (no reload, no history step); tapping a different tab still navigates; Explore with search results open still goes back to Explore's start, as before.

**Status: PR 1 built Dec 4 (branch `tap-to-top`, no database change).** `tap-to-top.e2e.mjs` 2/2 (TT-1 fails on the earlier build: nothing scrolls and Drafts falls back to Stacks); nav-float 5/5, back 16/16, profile-tabs 47/47, profile-drafts 7/7, explore 22, cards 22. Phone check and the full set to come (a navigation change).

**Checks for PR 2:**
- PS-1: on Home, Explore, Profile, someone's profile, Inbox, Settings and a follow list (iPhone and Pixel sizes), the page itself scrolls (no box inside it does), the header scrolls away with it, and the bottom bar stays at the bottom of the screen.
- PS-2: scrolled down, a sheet (Share, the sign-in sheet, a profile menu) and its backdrop cover the screen and the page behind doesn't scroll; closing it leaves the page where it was; a toast shows above the bar.
- PS-3: Back restores your place: feed → a Stack → Back, and Explore → a category → Back, land where you were; the feed loads its next page only near the end.
- PS-4: the editor and a Stack's page keep their full-screen layout (the page doesn't scroll).
- PS-5: cream to every edge (no grey beside the column, also in landscape); nothing scrolls sideways at 320 px; Select mode's bar stays pinned at the top while Profile scrolls.

**Status: PR 2 built Dec 4 (branch `page-scroll`, no database change).** `page-scroll.e2e.mjs` 4/4 (on the earlier build the page never scrolls, so PS-1 fails there by construction); nav-float 5/5 (now pinned with `position: fixed`, and NV-3 measures the page), tap-to-top 2/2; cards 13 and explore 17 now measure the page's scroll for PS-3. Feed and Explore remember the page's scroll for Back; the feed's and Inbox's next-page loading watch the screen, not a box. Tested here only in Chromium with phone sizes (iPhone 390×844, Pixel 412×915, 320 px, iPhone landscape). Not testable here, so phone checks: Safari's and Chrome's toolbars collapsing, Firefox, Samsung Internet, in-app browsers (Google, Instagram, TikTok), the keyboard, notch and home-indicator spacing, the installed app. Browsers without `:has()` (Safari before 15.4, Firefox before 121) let the page behind an open sheet scroll; without `overflow-x: clip` (Safari before 16) nothing changes, as nothing is wider than the screen. Phone check passed (owner, Dec 4). Full set on `ea1fb8e` passes (covering PR 1 too): 34 browser and guard suites (page-scroll 4/4, tap-to-top 2/2, nav-float 5/5, sign-in 79/79) and 13 database checks with both race scripts.

**PR 3, the Stack page (owner, Dec 4):** it opens looking as it does now; once you scroll, the page scrolls and the card grows to its full length, still a card inside its coloured frame (no fading or widening: "I want to still feel like I'm within the structure"). Back and ⋯ scroll away; the action bar stays at the bottom of the screen.

**Checks for PR 3 (written before coding):**
- SP-1: a long Stack opens as before: Back and ⋯ above the card, the coloured frame around it, and the action bar on the card's bottom edge 14 px above the bottom of the screen.
- SP-2: scrolling moves the page (no box inside it scrolls); Back, ⋯ and the band scroll away; the action bar stays put at the bottom with the frame below it; at the end the last pick and the date sit above the bar, and the bar is the card's real bottom edge.
- SP-3: a one-pick Stack still fills the screen with the bar at the bottom, and the page doesn't scroll.
- SP-5 (owner, Dec 4; changed twice after phone checks): at the top of the page the action bar (with the frame below it, one piece) is pinned to the bottom of the screen, as the page first looks; once you scroll down it slides away once and waits at the very end of the card as its bottom edge; in the middle, scrolling up or down, it stays away; back at the very top it slides in again. Reduce Motion fades it. One setting (`BAR_HIDE` in `lib/useBarHide.ts`): "attach" (now), "follow" (moves with the scroll, tried first), "scrollStop" or "never". The tag filter is removed (owner, Dec 4); a pick's tags stay as plain labels.
- SP-4: scrolled down, Comments covers the screen and the page behind stays still; Back from the Stack returns to where you were on the feed; nothing scrolls sideways at 320 px; the editor keeps its full-screen layout.
- SP-6 (PR #107 review): at the top and at the end of a long Stack, Share and Repost from the action bar cover the whole screen and work (Share: Copy, Escape with focus back on Share, Back on the same Stack and place; Repost: repost and undo). The moving dock would frame a pinned sheet inside it, so the bar's sheets are drawn outside it (`OverlayHost`, a portal) and the dock has no permanent `will-change`. On the build before the fix SP-6 failed (Share and Repost covered only the bar: 366 × 68 px at y 776, inside the dock). After the fix: stack-page 6/6, back-sheets 6/6, back 16/16, share-update 4/4, published 9/9, picks 44/44, cards 21 (6b skipped itself), profile-hold 9/9, page-scroll 4/4, nav-float 5/5, sign-in 79/79; no database run (no database change).

**Status: PR 3 built Dec 4 (branch `stack-page-scroll`, no database change); review passed at 3c44bcc.** Behaviour now "attach" (SP-5). Phone checks (owner, Dec 4): the first version (bar hidden on scroll down, back on scroll up) worked but came back with a jump and showed the Stack under its edge; the second (bar and frame as one piece, following the scroll) was "not any better"; the owner then chose "attach". Checks on the current code: `stack-page.e2e.mjs` 6/6 (SP-1 to SP-6; SP-1 to SP-5 fail on the earlier build by construction, SP-6 failed on the build before the overlay fix); page-scroll 4/4 (PS-4 expects the Stack page to scroll as the page), picks 44/44 (7c and 7d expect no tag filter; 7e checks the end of the page on a short screen), finalize 23/23 (14 measures the page, no tag filter), published 9/9, back 16/16, back-sheets 6/6, share-update 4/4, edit-publish 14/14, profile-hold 9/9, nav-float 5/5, sign-in 79/79, cards 21 (6b skipped itself, as before). Phone check of "attach" passed (owner, Dec 4). Full set on `98f146f` (code as reviewed at 3c44bcc) passes: 35 browser and guard suites (stack-page 6/6, page-scroll 4/4, picks 44/44, cards 22, sign-in 79/79) and 13 database checks with both race scripts.

**Stack page edges (owner, Dec 4, after #107):** before you scroll, the space under the card and at the top showed the app's cream instead of the Stack's colour (on a phone, the browser paints those from the page's base background and its theme colour). While a Stack is open, both take the Stack's colour; leaving it brings back the cream.
- SP-7: on a Stack, the page's base background (html and body) and the browser's theme colour are the Stack's colour; back on the feed they're cream again (#fcf9ea); a second Stack in another colour takes its own.

Phone check (owner, Dec 4): two more gaps. Scrolling up in the middle, the whole bottom went white (with the bar away, the card ran off the bottom with no frame or outline); and on a short Stack (3 picks) the card stretched to the bottom of the screen, white below its picks. Fix: the card's bottom edge (outline, rounded corners, shadow) with the frame below it stays pinned at the bottom whenever the card carries on below the screen (the bar slides away over it and comes back over it); a short Stack ends after its content, the bar right under it, the Stack's colour below.
- SP-8: in the middle of a long Stack (bar away), the bottom of the screen shows the card's bottom edge (outline and rounded corners) 14 px up, with the frame below it; at the top and at the end the bar sits exactly over it.
- SP-3 (changed): a short Stack ends after its content: the bar right under the date, the Stack's colour below it to the bottom of the screen, nothing to scroll.
- Phone check 2 (owner, Dec 4): "almost perfect"; back at the top, when the bar slid back in, the space at the bottom turned cream. Safari tints the space around its bottom toolbar from the pinned element at the bottom of the page, and the bar's dock had no colour of its own (Safari took the bar's cream). The dock is now the Stack's colour under the bar (SP-8 checks it). On `b182f98`: stack-page 8/8, published 9/9, back 16/16, back-sheets 6/6, share-update 4/4, picks 44/44, finalize 23/23, edit-publish 14/14, cards 21 (6b skipped itself), page-scroll 4/4, nav-float 5/5. Phone recheck to come.
- Phone check 3 (owner, Dec 4): on a Stack only a little taller than the screen, the bar's slide away and back looks like a glitch; "the goal is really just to have a smooth experience for super long stacks". So only a Stack whose whole unfolded page is taller than 1,400 px (about two phone screens; chosen by the owner) slides the bar away; every other Stack keeps it pinned at the bottom the whole time. For scale at phone widths: "Where I'd Get My Next Coffee Table Book" (4 picks) is 700 px, 12 short picks about 1,050 px, 15 picks with notes about 1,800 px.
- SP-9: on a phone screen with Safari's bars (390 × 664), a 4-pick Stack (700 px) and a 12-pick Stack (about 1,050 px), scrolled down to the end and back, keep the bar pinned at the bottom the whole time (it never leaves or slides); the 15-pick Stack with notes (about 1,800 px) still slides it away (SP-5).
- Found while testing: SP-6's Back case failed twice in about eight runs (closing Share with Back at the top of a long Stack left the page scrolled to the end). Focus going back to the Share button could scroll the page to the button's own place in the page (the bar belongs at the end of the card). Sheets now return focus to their opener without scrolling (`preventScroll`, in BackOverlay and useSheetFocus); four runs in a row clean since.
- Status: `stack-page.e2e.mjs` 9/9 (SP-9 failed on the build before: the 12-pick Stack's bar slid away).

**Status: built Dec 4 (branch `stack-page-edges`, no database change).** The Stack route's `generateViewport` sets the theme colour (the app's oklch colours as hex, `themeHex`); `usePageColor` sets the base background while a Stack is open. A first try setting the theme-color tag from the page didn't hold after opening a Stack from the feed (Next.js rewrites the tag on navigation). `stack-page.e2e.mjs` 7/7 three runs in a row (SP-7 failed on the earlier build: cream background and theme colour on a blue Stack).

### P10 — Retire Manage stacks and superseded paths

**Outcome:** every create/edit/profile/settings flow lands at a working destination with no link to obsolete management. Depends on P5–P9 replacement actions and P7 atomic deletion. Remove ManageScreen and links, the old reorder/feature UI and unused callers; retire legacy writer capability without deleting required historical sort data. Existing `/settings/stacks` bookmarks receive a deliberate safe redirect to the relevant owner-profile list, including drafts, rather than a dead page.

**Checks:** search reachable code for `/settings/stacks`, `SHOW_DRAFTS`, old featured/reorder settings and editor fallbacks; validate Back after open-from-Stack and open-from-Drafts, full-page reload and stale links. New publish Done respects pins-first ordering: a new Stack goes immediately after pins, while an edited Stack stays in place. Update create-flow tests only where the new profile requirements intentionally supersede an assertion.

**Trace (Dec 3):** reachable: Settings › Manage stacks, and the editor's edit Exit (back to `/settings/stacks`, or `?filter=drafts` with `SHOW_DRAFTS`). The legacy writers are already retired by P5a (`set_stack_order`, updates to `pinned_stack_id`, `pin_note` and `profile_position` all refused for signed-in users; checked on the test database), and nothing reads `profile_position`: no database change.

**Checks (written before coding, Dec 3):**
- MS-1: Settings has no Manage stacks row, and nothing in the app links to `/settings/stacks`.
- MS-2: an old `/settings/stacks` link opens your profile instead, in place of the old page (Back doesn't land on it): Stacks for no filter, All or Public; Private & Invite Only for Private or Invite Only; Drafts for Drafts. Signed out, it opens the profile's sign-in.
- MS-3: an edit opened from the Stack page: leaving unchanged returns to the Stack page; leaving changed says "Changes saved as a draft", returns to the Stack page, and Profile › Drafts shows the edit (also after Back). Opened directly (no page behind it, or after a reload): unchanged goes to the Stack's page, changed to Profile › Drafts. Edits opened from Drafts keep P8's return.
- MS-4: publishing a new Stack, then Back to profile: it shows right after the pinned Stacks; publishing an edit keeps the Stack's place.
- Tests that used Manage stacks now use Profile: deleting a draft (drafts 2c), edits listed in Drafts (drafts 4b, edit-publish V8-5, back), the share sheet (BK-6 retired with the screen), the Updated label (picks 8c retired; 8b checks the Stack page), and the old-wording scans (published V10, share-update V9-2) now read the profile.

**Status: P10 built Dec 3 (branch `p10-retire-manage`, no database change).** `profile-retire.e2e.mjs` 4/4 (MS-1 fails on the earlier build: Settings still linked to Manage stacks); back 16/16, drafts 32/32, edit-publish 14/14, picks 44/44, back-sheets 6/6, published 9/9, share-update 4/4, settings-panels 14/14, profile-drafts 7/7, profile-tabs 47/47, profile-menu 17/17. Phone check passed (owner, Dec 3). Full set on the final code passes: 31 browser and guard suites (profile-retire 4/4, sign-in 79/79) and 13 database checks with both race scripts.

### P11 — Reconciliation and final checks

**Outcome:** docs, implementation and tests describe the same profile; source screenshots remain traceable. P11's import/spec/plan work is prepared here, while each application slice and all device checks are pending.

**Checks:** cross-reference each source P1–P13 and AC to the slice above. Run the final relevant browser/DB checks on production's PostgREST version; keep test-target guards. Record actual iOS Safari and Android Chrome, safe areas, hold versus scroll, keyboard/screen reader, Reduce Motion and bulk-delete error recovery separately. Leave real-device results pending until performed. Do not label unavailable device checks passed.

**Status: done Dec 3 (branch `p11-reconcile`).** The spec's Flow 8, its Back rule and coverage table, `user-flows/profile.md` and `edit-stack.md` follow the built profile (the Dec 1 menu decision, counts off by default, the Buckets "coming soon" tab, the Dec 3 visitor view, No links yet for visitors, Report as its own step, Manage stacks retired, Back closing Share and sign-in sheets). The checklist marks P5a–P10 and P12 done with PRs and checks, and traces every source task and AC to its slice and checks, with agreed deviations. Seventeen styles left unused by earlier slices are removed. Real-device validation stays pending: the owner's phone checks passed for every slice, but device, OS and browser versions and the separate safe-area, hold-versus-scroll, VoiceOver, Reduce Motion and bulk-delete-recovery checks weren't recorded. The local test environment runs PostgREST 14.5, as production does.

## Test and release discipline

Use the agreed speed workflow: run the regression and affected suites after a small fix, reuse one healthy environment/build per code version, and run the broader relevant set once on the final version. Start with two independent browser workers when useful. Serialize migrations, rollback and shared fixtures. Before/after proof is focused on non-obvious regressions rather than rebuilding every old version. Preserve owner-access, atomicity, late-response, conflict and duplicate-prevention coverage. Do not rerun create-flow suites for this documentation-only import.

**Faster defaults (agreed Dec 1, after PR #91):**
- **Small visual or styling changes** (colours, sizes, spacing, copy): run only the affected suites (usually the profile ones); no full set and no fails-on-old-code proof. A screenshot compared with the design is the evidence.
- **The full set is for changes to data, saving, sign-in or navigation**, run once, after the user's phone check of the preview, so a follow-up fix doesn't restart it.
- **Before any full set (agreed Dec 1):** list the app and database code changed since the last successful full run. Docs only, or only a phone check: record the results, don't rerun. Code changed: run the suites that reach that code (explain which and why). A full set only when the scope or an unresolved failure justifies it.
- **Fails-on-old-code proof is for bugs and behaviour** (saving, permissions, late responses, Back), where a test that passes for the wrong reason would hide a broken feature.
- **Docs:** one status line per change in the plan and the checklist, not a full write-up. Release docs for migrations stay complete.
- **Send the preview link** whenever something needs a phone check and isn't live yet.
- The user can still ask for the full workflow on anything risky.

Any pin/bulk-delete/settings migration gets local upgrade and rollback verification, exact release order, read-only production verification and a separately authorized rollout. This handoff does not apply migrations, mutate live profiles or start implementation.

## Prompt when ready to start

> Finish the current create-flow work before starting Profile v2. When I explicitly name a profile slice, read `docs/profile-v2-plan.md`, `project/party-mode/profile-v2/INTEGRATION.md`, the relevant source rules/screenshots and current repo spec. Refresh the code trace first. State the one user-visible outcome and acceptance checks, then implement only that slice with its matching visuals. Reuse existing validation, data access, auth, sharing and navigation where they fit. Include required server permissions, atomicity and failure recovery. Add no speculative abstraction, dependency or migration. Use focused tests after changes and one broader relevant pass on the final version. Report reuse, additions, verified checks and remaining gaps. Stop when that slice's checks pass.
