# Stack Party Mode v1 build plan

Revision Nov 29, 2026. The [create-flow v4 plan](create-flow-v4-plan.md) now supplies the next create/edit delivery sequence V1–V10. The original plan below supplies wider product outcomes. Its numbered tasks are not a completion ledger; use the [current checklist](create-flow-checklist.md) and code to identify remaining work. Share update (Task 13) is retired by the confirmed v4 decision.

## Queued profile revision — Nov 30

After current create-flow work (including the Back/history follow-up) is complete, the user may start a named slice from [Profile v2](profile-v2-plan.md). Its [checklist](profile-v2-checklist.md) is the delivery ledger. Profile v2 supersedes Task 9's single Featured Stack/full-profile Reorder/Manage stacks controls and retires Task 19 Asks. Three Public profile pins, atomic bulk delete, new tabs and the shared tile design replace those paths. Read the integration notes for missing settings/Bucket prerequisites and preserve the latest Invite Only naming. Source archives remain historical references.

## Give this to Claude Code

> Read this plan, `docs/stack-spec.md`, the relevant files in `docs/user-flows/`, and the Party Mode references in `project/party-mode/`. The functional spec defines behavior. The prototypes show the intended design. This plan sets the build order. Start from current `main` on a new branch. For the create-flow redesign, start with V1 in `docs/create-flow-v4-plan.md` and its checkpoint. The original Task 0 audit has its own report; do not restart it by default. For other work, implement only the task I name. If a task has independently reviewable work, split it into separate diffs and demonstrate each outcome in sequence.

The original handoff was reviewed on `main` at `89077cb` (PR #30). The v4 reconciliation was inspected at `9815dff` (PR #68). The existing Next.js and Supabase app has account/session code, Stack routes, an editor, and building blocks for sharing, access, blocking and engagement. Audit the current implementations before reusing them. The existing legacy routes include `/s/[id]`, `/u/[handle]` and `/create`. Canonical handle-and-slug URLs and new sign-in/publish flows have since shipped. Preserve their compatibility protections while changing the editor.

## Rules for every task

Build the v1 scope in the spec. Leave Wrapped disabled and leave per-pick replies, reminders and Project Louie changes out. Verify each new surface at phone and desktop widths as it lands.

- **Build one working path through the app.** Start by stating the outcome, the entry point, which existing code you will reuse, and what you will demonstrate when done. Keep behavior, validation, permission checks and any necessary migration in the same change. No placeholder buttons or production mock data.
- **Keep the diff proportional.** Use the existing Next.js and Supabase stack. Extend an existing component, data operation or policy when it fits. Add a dependency, endpoint, table or abstraction only when the current outcome needs it, and explain the reason in the handoff. Reuse styles as a second real use appears. Keep cleanup within the affected flow and remove superseded code once its callers have moved.
- **Enforce access on the server and database.** Derive the actor from the authenticated session. Validate writes, ownership and visibility at their boundaries. Review grants and Row Level Security (RLS) for exposed tables and functions. Keep privileged credentials server-side and ordinary user paths under user-scoped access. Return only the data each view needs. Use the project's existing auth and database patterns where they meet the new requirements. See [Supabase's RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security).
- **Make writes safe to retry.** For actions such as publishing, pinning or generating a notification, use the data constraints or transaction needed to prevent duplicates and partial writes. Keep old migrations intact, make new migrations additive where possible, and test against existing data in a local or isolated preview environment. Use test accounts and synthetic data. Leave deployment and production DB changes for the release decision.
- **Verify before stopping.** Demo the real user path and a meaningful failure or boundary case. Test access-sensitive behavior through direct routes and relevant APIs or database policies as well as the UI, using a signed-out visitor, an owner and a second user. Add targeted regression tests for access, persistence or data integrity. Run the repo's applicable lint and build commands, and exercise any changed migrations locally. Report exact checks, results and what could not be verified. Review the diff for unused code and stop once the checks pass.
- **Make small decisions in scope.** Apply the spec's proposed defaults unless there's a conflict. When an unresolved decision changes access, publishing, existing-user data or expected scope, bring the specific choice and your recommendation to me before implementing that behavior. Continue work that doesn't depend on the answer.

## Phase 1 · Publish one real Stack

**0. Trace the current path and establish a baseline.** Run the current app against a local or preview database if available. Trace sign-in, create, publish and the signed-out shared link through their UI, server and database entry points. Read the corresponding migrations and policies. Report what to keep, adapt or replace with file references, baseline check results, and how you will preserve existing accounts, drafts and shared URLs. In particular, check actual usage and data for legacy visibility, password accounts and legacy item formats. Inspect Unlisted visibility in the Data API and RPCs. The existing migration treats it as readable by eligible viewers while excluding it from app listings. Demonstrate the access model in later tasks. Stop here before editing feature code.

**1a. Sign in with an email code and resume the attempted action.** Start from the signed-out Profile tab and a protected action. Use the agreed six-digit code and ten-minute expiry. Cover resend, expiry, cancellation, first-time profile setup, session persistence and logout. Verify an existing verified account opens its original profile and the pending action runs once. If there is no usable local email flow, report that verification gap.

**1b. Sign in with Google to the same account.** Use the provider callback and the same profile setup and action-resume path as email. Test email-first and Google-first accounts for the same verified email, cancelled consent and a safe return destination. Verify provider linking in an isolated environment before retiring the old login flow. Confirm a rollout path for existing users who cannot use the new method before switching production sign-in.

**2. Create a draft that survives refresh.** The v4 update replaces the separate Title/Description steps with Build. Implement V1–V3 in the [create-flow plan](create-flow-v4-plan.md), preserving owner-only loose drafts, one-second queued autosave, version compatibility, status/retry and stable IDs. Keep the existing ID and saved content when old drafts resume.

**3. Publish a Public Stack and open its link signed out.** The v4 Finalize redesign is V5–V7 and V10. Theme/privacy have defaults; category and city are optional. Reuse server validation, idempotent publish/status checks, immutable slug and working canonical/legacy URLs. The shared page and existing published data remain intact.

## Phase 2 · Make Stacks safe to edit and share

**4. Build and arrange a full Stack.** Follow V2–V4 for the new card/keyboard, long-press drag, section arrows and retirement of Edit/delete/Arrange controls. Keep 15 picks, five sections, existing field/tag limits and two links per pick. Test stable IDs and legacy conversion through reordered and reopened drafts. Resolve section-deletion Undo before changing it.

**5. Change who can open a published Stack.** Add Public, Unlisted and Private controls and owner-only management. Exercise the canonical URL, legacy URL, direct data access, profiles, and any existing search, feed or repost surface still reachable. An Unlisted link should work for eligible visitors without making those Stacks enumerable through ordinary listing APIs. A Private Stack should be inaccessible to other users even via a previously shared URL. Verify signed-out and second-account behavior on each transition, including stale references and caches. Repeat these checks when new surfaces are added.

**6. Edit an existing Stack without changing its link.** Follow V8–V10. Editing mirrors Build → Finalize → Publish, applies owner-authorized settings atomically, uses the existing Stack/slug and ends on Published. Include the missing two-device conflict path and confirmed failure recovery. Keep engagement, surviving pick IDs, content-only Updated and feed/profile chronology. Exiting retains an edit draft.

**7. Delete a draft or published Stack.** Implement the respective confirm or undo behavior specified for each. Verify a removed draft leaves its live Stack intact, a removed Stack disappears from its surfaces and cannot be revived by a stale tab, and retries remain consistent.

**8. Share a working link.** Add Copy, Open page and Add to bio. Verify signed-out link-page rendering, signed-in detail, tag filtering and Private share messaging. Then add social preview images as a separate diff under this task. Verify Public and Unlisted previews, a generic fallback for Private or deleted Stacks, and cache invalidation for changes. Verify eligibility on the image route itself. Confirm the server-side emoji format before image work (G-4).

## Phase 3 · Let people find and follow useful Stacks

**9. Open and manage a creator profile.** Follow the queued [Profile v2 plan](profile-v2-plan.md), implementing only the user-named slice after create-flow completion. It supersedes the earlier owner-profile handoff: ⋯ menu, Stacks/Saved/Reposts/Drafts/Connect, up to three Public pins, first-published ordering, shared tiles, owner actions, atomic bulk delete and visitor-only Public content. Featured, full-profile Reorder, Manage stacks and Asks retire in the plan's dependency order. Photo crop/upload remains its separate existing outcome, not a prerequisite for moving the header controls. Preserve handle redirects and server-side access.

**Task 9 acceptance checks.** Use the Profile v2 AC mapping and delivery checklist. Include three-pin concurrency/eligibility, old-feature migration, pin-only Move, Private/Invite Only isolation, search-scoped Select all, all-or-nothing delete, edit-draft recovery/return, direct-route/second-account/blocked access and existing shared URLs. Record actual iOS/Android checks separately.

**9b. Scroll from Stack to Stack on a profile (owner, Dec 7).** Opening a Stack from a profile, the person can keep scrolling into the next Stack (down) or the one before (up), in the order of the tab they came from, without going back to the grid. Profiles only for now; the lessons go to feeds, buckets and search later.

Decisions (owner, Dec 7):
- Profiles only: your own (`/profile`) and anyone's (`/{username}`).
- Your own profile includes your Private and Invite Only Stacks when the tab you came from shows them.
- Drafts are left out (they open in the editor).
- There's no design: build one from the existing band and card styles, and adjust after the phone check.

How it works:
- **The sequence.** It's the tab's list as shown when the Stack was opened: the same tab (Stacks with its Public / Private and Invite Only list, Saved, Reposts; Buckets and Drafts don't take part), the same order (pins first, as the grid shows them) and the same filter. It's kept for the visit; opening a Stack any other way (feed, Explore, a link, a notification) gives the single Stack page as today.
- **One Stack at a time (owner, Dec 7, after two phone checks).** Up and down reads the Stack as today and never changes it. Under its card, a row: "‹ Previous · 4 of 12 · Next ›"; done reading, Next shows the next Stack at once at its top (Previous the one before, also at its top). A swipe left or right does the same (not from the screen's sides, which are the browser's Back), and so do ← → on a keyboard. On the last Stack the row's Next is off and the end card sits right under it.
- **Each Stack keeps** its own band, colour and wallpaper, and the browser's theme colour is the Stack shown.
- **The action bar** (💬 ♡ 🔖 ↻ Share) is the Stack's own, sliding away and docking at its end as it does today.
- **Comments.** The comments sheet covers the screen and stops the page scrolling while it's open, so moving on needs it closed (the owner's caveat). Its Back and Escape work as today.
- **The address follows.** Changing Stack, the address becomes that Stack's own (replacing, no extra Back steps). Share, copy link and a reload mean that Stack; a reload opens it as a single Stack page.
- **Back** returns to the profile, on the same tab and list, scrolled so the last Stack read is in view.
- **The end.** After the last Stack, a card: "That's everything from @{username}" (yours: "That's all your Stacks") with "Back to profile". Above the first Stack there's nothing more.
- **Every Stack works as on its own page:** Like, Save (the Save sheet, bucket picks, select mode), Repost, Share, the owner's ⋯ (Edit, visibility, Duplicate, Delete). Deleting one takes it out of the sequence.

Checks:
- PS-1. From a profile's Stacks tab (a visitor and your own), opening the 3rd of 6 Stacks shows it as today, alone, with "3 of 6" under its card; reading to its end stays on it. Next (or a swipe left) shows Stack 4 at its top, Previous (or a swipe right) Stack 3 again.
- PS-2. The order and filter are the tab's: pins first; your Private and Invite Only list gives only those; Saved and Reposts give theirs; Drafts and Buckets tiles open as before (no sequence).
- PS-3. Changing Stack, the address becomes each Stack's own, with no extra history entries. Back returns to the profile on the same tab and list, with the last Stack read in view.
- PS-4. The action bar is the Stack shown: a like on Stack 4 saves to Stack 4, and Share there shares Stack 4's address. It docks at the Stack's end.
- PS-5. With comments open, the page doesn't scroll and a swipe doesn't change Stack. After Done or Back the sheet closes and scrolling works again.
- PS-6. The browser's theme colour and the page background are the Stack shown.
- PS-7. On the last Stack, Next is off and "That's everything from @{username}" with Back to profile sits right under the row. On the first, Previous is off. A swipe past either does nothing.
- PS-8. Opening a Stack from the feed, Explore, a link or a notification gives the single Stack page: no row, and a swipe does nothing.
- PS-9. A reload on a later Stack opens it alone (as a single Stack page).
- PS-10. One Stack is on the page at a time. Neighbours are read ahead with comment counts only, and a Stack's comments load when opened.
- PS-11. The owner's ⋯ on a later Stack works. Deleting it removes it from the sequence and the next one opens in its place.
- PS-12. Nothing scrolls sideways at 320 px ("‹ Previous · 5 of 30 · Next ›" fits under the card and shows over the bar's frame), and the bar's slide-away and dock (SP-5, SP-9) still hold.
- PS-13. Owner's phone check on the preview.
- PS-14. Reading never changes Stack: the wheel, a finger up and down, a short sideways move, a mostly up-and-down diagonal, a swipe from the screen's side. Next, Previous and ← → do; from the end of a long Stack the next opens at its top.
- PS-15. When the nearby Stacks can't be read (after the data library's own retries), the row says "Couldn't load the next Stack." with Try again, Next stays off, and Try again reads them; from the first Stack, Next then shows the second, still in the reader.

**Status: built Dec 7 (branch `profile-scroll`, no database change).** A Stack opened from a profile tab (yours: Stacks with its list, Saved, Reposts; anyone's: Stacks) carries the tab's list in memory, so a reload or any other way in gets the single page. The Stack page keeps the opened Stack where it was and adds the next Stack after its end and the one before above its top, reading them with counts only (their comments load when opened); a Stack ends with its card, so a short one's next follows straight on. Only the Stack on screen and its neighbours stay on the page, and one above is added or taken away only once the page is still, with the page moved by as much so nothing jumps. `profile-scroll.e2e.mjs` 13/13 (PS-1 to PS-12; it caught a scroll that ends in the frame it starts leaving the Stack above off the page). `stack-page` 9/9, `page-scroll` 4/4, `back` 16/16, `back-sheets` 6/6, `profile-visitor` 9/9, `profile-tabs` 47/47, `profile-hold` 9/9, `buckets-add` 12/12, `published` 9/9, `picks` 44/44, `tap-to-top` 2/2. **Owner's phone check (Dec 7): it worked but the page jumped.** With short Stacks several share the screen, and the page kept only the Stack in focus and one each side, so it took away a Stack still on screen (or cut the page short under you). Now the Stacks within about two screens stay; one goes only once it's well out of sight, and one above changes only while the page is still. New PS-14 failed on the earlier code (three jumps, one of 222 px the wrong way) and passes now; `profile-scroll.e2e.mjs` 14/14, `stack-page` 9/9, `page-scroll` 4/4, `back` 16/16, `profile-visitor` 9/9. Phone check again; the full set after it (navigation).

**Rebuilt Dec 7 (owner after the second phone check: "still glitchy").** Moving between Stacks is now one Stack at a time: past either end, a sixth of the screen shows the next Stack's edge (or the one before's) behind a thin line; pulling further and letting go moves on at once, to the next one's top or the one before's end. Nothing is added or taken away above what you're reading, so nothing can jump. PS-14 replaces the jump check. `profile-scroll.e2e.mjs` 14/14 (it caught a wheel run into the end of a short Stack moving on; the wheel now counts only from a scroll that starts at the edge); `stack-page` 9/9, `page-scroll` 4/4, `back` 16/16, `back-sheets` 6/6, `profile-visitor` 9/9 (no result printed on the first run, 9/9 on the rerun), `profile-tabs` 47/47, `buckets-add` 12/12, `picks` 44/44. Phone check again; the full set after it (navigation).

**Rebuilt again Dec 7 (owner after the third phone check: the pull "doesn't work at all").** The pull past an edge fought the phone's own bounce, and the tests (Chrome pretending to be a phone) couldn't see that. Now up and down only reads; the Stack changes with Next and Previous in a row under the card (owner: "when you are done scrolling, you click next"), a sideways swipe or ← →, at once and at the top. `profile-scroll.e2e.mjs` 14/14 (on the way, the row was drawn under the bar's frame colour and invisible though in place; PS-12 now checks it shows); `stack-page` 9/9, `page-scroll` 4/4, `back` 16/16, `back-sheets` 6/6, `profile-visitor` 9/9, `profile-tabs` 47/47, `buckets-add` 12/12, `picks` 44/44. Phone check again; the full set after it (navigation).

**Review fix (Dec 7): recovery when the nearby Stacks fail to load.** A failed read was only tried again on a change of Stack, and on the first Stack Next stays off until the next one is read, so the reader was stuck there with no way on and nothing said. Now the row says "Couldn't load the next Stack." (or previous) with Try again, which reads them again. The nearby Stacks are also read only once it's known who's reading, so their likes, saves and reposts are the reader's (they could be read signed-out-style while sign-in was still loading, which is also what hid a single failed request). The data library already retries a dropped request three times (1, 2, 4 s), so PS-15 fails every read until Try again. New PS-15 failed on the earlier code (four failed reads, then stuck on "1 of 6" with Next off and no message) and passes now; `profile-scroll.e2e.mjs` 15/15.

**Owner's phone check (PS-13) passed Dec 7. Full set on the branch (at ca4cfa9): 58 suites, all passed, including `profile-scroll` 15/15 (now part of the full set), `sign-in` 79/79 and `explore` 34/34.**

**9c. Profile photo (owner, Dec 8).** Today every avatar shows initials. This adds the designed photo (spec: Flow 8 › Profile photo) and shows it everywhere an avatar shows. Decisions (owner, Dec 8):
- Photos live in Supabase Storage: a public `avatars` bucket, read by anyone, written only by the photo's owner.
- Everywhere an avatar shows; initials stay for anyone without a photo.
- The share images and the profile share card draw the photo too.

How it works:
- **Edit profile.** The photo (or initials) with Add photo / Change photo. Tapping either opens a sheet: Choose from library, Take photo, Remove photo (only when there is one) and Cancel, with "JPG, PNG or HEIC, up to 10 MB. Your photo is public on your profile."
- **Move and scale.** A chosen image opens a circle guide: drag to place it, a zoom slider from 1× to 3×, Cancel and Use photo. Use photo puts a 400×400 square crop in the Edit profile draft; nothing changes until Save, and Cancel in Edit profile drops it.
- **Save.** The crop is uploaded as a 400×400 JPEG to your own folder, your profile points at it, and the previous photo's file is removed. If saving the profile fails, the new file is removed and nothing changes. Remove photo then Save goes back to initials and removes the file.
- **Can't read it.** A file over 10 MB, or one the browser can't open (a HEIC outside Safari, a broken image), shows a toast and changes nothing.
- **Where it shows.** The profile header (yours and visitors'), Edit profile, the Stack page's author, feed, Explore and search cards, comments, Inbox, follower and following lists, Settings › Blocked accounts, @mention suggestions, the signed-out link page, bucket pages, the share images and the profile share card. Initials where there's no photo.
- **The database and storage** (one migration, with its rollback): a `photo` column on profiles holding the file's path, which can only point into the person's own folder. The `avatars` bucket: anyone reads; only you write, replace or delete in your own folder; JPEG only, up to 1 MB (the 400×400 crop is far smaller). Every read of a person (profiles, authors, commenters, Inbox actors) brings the photo with it.
- **Testing.** The test setup gets Supabase's storage service, so uploads, reads and the folder rules are tested for real.

Checks:
- PH-1. Edit profile shows your photo or initials with Add photo / Change photo; tapping opens the sheet (Choose from library, Take photo, Remove photo only when there's a photo, Cancel) with the note.
- PH-2. Choosing a JPG or PNG opens Move and scale (circle guide, drag, zoom 1–3×, Cancel, Use photo); Use photo shows the crop in Edit profile; nothing is saved until Save, and Cancel drops it.
- PH-3. Save: the photo shows on your profile at once and for another account after a reload; the stored file is a 400×400 JPEG in your folder; the previous file is gone.
- PH-4. Remove photo, then Save: initials everywhere again, and the file is gone.
- PH-5. A file over 10 MB, or one that can't be read, shows a toast and changes nothing.
- PH-6. The photo shows everywhere listed above, with initials for someone without one.
- PH-7. The share images (preview and the saved PNG) and the profile share card include the photo, and initials without one.
- PH-8. Storage and the database refuse: writing in someone else's folder, replacing or deleting someone else's photo, a file that isn't a JPEG or is over 1 MB, uploading signed out, and pointing your profile at a file outside your own folder. Anyone, signed out too, can read a photo. (`supabase/tests/profile_photo.test.sql` and a storage test)
- PH-9. A photo that identifies someone has alt text ("Renata Díaz"); repeats next to their name are hidden from screen readers.
- PH-10. At 320 px Move and scale fits, and the slider and buttons are reachable.
- PH-11. Owner's phone check on the preview, including Take photo with the phone's camera and a HEIC from an iPhone's library.
- PH-12. A save that goes through but whose answer is lost: the app settles what happened before deleting anything, so the new photo stays live and loadable, and only the photo it replaced is removed.
- PH-13. Two tabs replacing the same starting photo, one after the other: only the last photo is left in storage (each deletes the photo its save actually replaced, not the one it opened with).
- PH-14. The first save goes through, its answer is lost, and the retry is refused (401, an expired sign-in): the upload is kept and the active photo still loads; after signing in again the save is settled by the database and the photo it replaced is removed.
- PH-15. Replacing A with B succeeds but removing A fails once: B is live and loads, A stays listed for removal, and the next visit removes A while B keeps loading.

Release: the bucket, its rules and the migration go to production first, after a read-only check of production and your go-ahead; then the merge.

**Status: built Dec 8 (branch `profile-photo`; migration `20261215000000_profile_photo.sql` with its rollback, not yet on production).** `profile-photo.e2e.mjs` 11/11 (PH-1 to PH-10, and PH-3b: a failed profile save removes the new file), with real uploads through Supabase Storage in the test setup; `profile_photo.test.sql` passes, fails on the old schema, and the rollback runs twice cleanly. Affected suites pass: `cards` 22, `stack-page` 9, `share-images` 9, `share-link-page` 14, `profile-menu` 17, `profile-visitor` 9 (one earlier run timed out on VP-8's backdrop tap; two reruns passed), `comment-delete` 9, `buckets-page` 14, `explore` 34, `back-sheets` 6, `settings-panels` 14, `feed-actions` 8, `finalize-preview` 12. Every read of a person brings `photo`, so production needs the migration before the preview works.

**Replacement fix (Dec 9; migration `20261216000000_profile_photo_replace.sql` with its rollback, not yet on production; the first migration went live Dec 8 and the owner's phone check passed).** `set_profile_photo(request, photo)` is now the only way to change the photo: it returns the path it actually replaced, which is the only file the app deletes, and asking again with the same request changes nothing and answers from its record. A lost answer is asked again before anything is deleted; if no answer comes, the upload is kept and settled before the next save. PH-12 and PH-13 failed on the earlier code (the profile pointed at a deleted file, which returned 400; the first tab's photo stayed in storage) and pass now: `profile-photo.e2e.mjs` 13/13, `profile_photo.test.sql` and `profile_photo_replace.test.sql` pass (the new test fails without the migration; the rollback runs twice cleanly), `profile-menu` 17, `profile-tabs` 47, `share-images` 9, `settings-panels` 14.

**Uncertain saves (Dec 9, same unreleased migration, amended).** Once an attempt may have gone through, a later refusal no longer counts as an answer: the upload is kept and the save is remembered in the browser until `settle_photo_save(request)` gives a final one (on the next photo save, a reload or after signing in). Settling a request that never arrived closes it, so a late arrival can't apply it. PH-14 failed on the earlier code (the committed upload was deleted; the active photo returned 400) and passes now: `profile-photo.e2e.mjs` 14/14, both photo database tests pass (the settle checks fail on the earlier migration; the rollback runs twice cleanly), `profile-menu` 17.

**Retryable cleanup (Dec 9, app only).** A photo the database has said is unused (replaced by a normal or settled save, or an upload that never went live) stays on a list in the browser until Storage reports removing it, or your folder no longer lists it; a failed removal is tried again on the next save, a reload or after signing in. PH-15 failed on the earlier code (A stayed in storage after the next visit) and passes now: `profile-photo.e2e.mjs` 15/15, both photo database tests, `profile-menu` 17.

**Merged Dec 9 (#130)** after the owner's phone check and a clean full set (64 suites). **Follow-up (Dec 9, branch `photo-crop-buttons`):** Move and scale's Cancel, Use photo and zoom row were shaded by the circle's dimmed surround (owner's phone check); they now sit above it, and the title keeps clear of the buttons at 320 px. `profile-photo.e2e.mjs` 16/16 (new PH-16: the buttons stay bright; PH-10 now also checks the title is clear).

**10a. Read the For you feed.** Show Public Stacks with the specified cards, pagination and loading/empty states. Verify pagination stays stable and visibility or block changes across accounts affect results.

**10b. Follow a creator and see Following posts.** Show Public posts and eligible reposts from followed creators. Verify follow/unfollow, deduplication and empty states. Carry the bilateral block rule into feed and profile access.

**11. Find a Stack through Explore.** Add search, recent searches, Trending and the fixed 12-category taxonomy. Verify category expansion on mobile and desktop, real search results, and the absence of non-Public content. Trending uses real likes once Task 12a lands.

**11b. Trending cards like feed cards (owner, Dec 6).** Checks:
- TR-1. A Trending card's band shows no category, only "N picks", on the same side as the feed card's (the right).
- TR-2. Its bar is the feed card's: 💬 · ♡ · 🔖 · ↻ · Share (the arrow, no word), with counts; it fits the card without scrolling at 320 px.
- TR-3. 💬 opens the comments sheet over Explore with the Stack's comments; a comment posts; Done closes it and Back closes it, staying on Explore.
- TR-4. Like, Save and Repost on a Trending card work as on the feed (Save at once, no chooser).
- TR-5. Owner's phone check on the preview.

**Status: built Dec 6 (branch `explore-trending-cards`, no database change).** `explore.e2e.mjs` 25/25 (TR-1 to TR-4 replace 13; on the earlier code TR-1 failed and TR-2 found no feed bar); `cards` 21/21 (6 and 6b now read the band without a category), `feed-actions` 8/8, `stack-page` 9/9. Trending loads its comments as the feed does; the feed card and the Trending card share one comments piece. Owner's phone check (TR-5) passed Dec 6.

**11c. Explore performance follow-up to #117 (owner, Dec 6).** Checks:
- EP-1. A search or a category doesn't read Trending: its response holds no Trending Stack; Back to Explore still shows Trending.
- EP-2. A Trending card's 💬 count is what the viewer may see, without the threads: a commenter the viewer blocked isn't counted; signed out, every comment is.
- EP-3. A Trending card reads its comments on the first 💬 only (none at page load; closing and opening again reads nothing more); posting and replying still work.
- EP-4. Signed out, 💬 shows the comments and Post asks to sign in.
- EP-5. The first Explore response with a Trending Stack of 300 comments, before and after (recorded below).
- EP-6. A thread longer than the API's row limit (1,000 on Supabase; the test API runs with it): the card's count is exact, every comment comes, and a post adds one.
- EP-7. Back from Google to reply, if the first read of the thread fails, Try again keeps the reply to that comment and the post attaches to it.

**Status: built Dec 6 (branch `explore-perf`, no database change).** Trending reads `comments(count)` (the same access rules as the threads, so blocks are respected; `stacks.comments_count` isn't, it counts everyone), and a card reads its thread on the first 💬 and keeps it while on screen. EP-5, signed out, a Trending Stack with 300 comments: `/explore` 189,816 → 35,317 bytes (35,275 without that Stack); `/explore?cat=Food & Drink` 175,359 → 16,173; `/explore?q=perf` 333,248 → 174,362 (the rest is the search results' own threads, which feed cards still preload). `explore.e2e.mjs` 29/29 (EP-1 to EP-4; EP-1 and EP-3 failed on the earlier code, EP-2 and EP-4 guard what stays the same; TR-3 now waits for the thread to load); `cards` 21/21, `feed-actions` 8/8, `back-sheets` 6/6. **Review fixes (Dec 6):** a thread longer than the API's row limit came cut at 1,000 and the count then fell to what had come; a card now reads the thread page by page until it has the exact count the viewer may see, keeps that total and adds one per post. Back from Google to reply, a failed first read dropped the reply; the reply now waits for a read that succeeds, so after Try again the post attaches to that comment. The test API now runs with Supabase's 1,000-row limit (`web/e2e/README.md`). New EP-6 and EP-7 failed on the earlier code (1,000 of 1,003 shown; "Comment on…" instead of the reply) and pass now; `explore.e2e.mjs` 31/31, `cards` 21/21, `feed-actions` 8/8, `back-sheets` 6/6. `/explore` with the 300-comment Stack is still count-only: 35,323 bytes.

**11d. Search and category results read comments on first open (owner, Dec 6; after 11c).** Checks:
- ER-1. A search's and a category's response hold no comment text, only each result's count.
- ER-2. A result's 💬 count is what the viewer may see.
- ER-3. No comment reads at load; a result's first 💬 reads its thread once (reopening reads nothing more); a comment posts and the count goes up.
- ER-4. Search and category response sizes with a 300-comment Stack among the results, before and after (recorded below).

**Status: built Dec 6 (branch `explore-results-lazy`, on top of 11c; no database change).** Search and category results read `comment_count:comments(count)` and use the same card comments piece as Trending (pages past the row limit, exact total, reply kept through a failed read). ER-4, signed out, the 300-comment Stack among the results: `/explore?q=perf` 174,349 → 19,544 bytes; `/explore?cat=Food & Drink` 174,589 → 19,784. `explore.e2e.mjs` 34/34 (ER-1 and ER-3 failed on 11c's code, ER-2 guards the count); `cards` 21/21 (8b: a search result's comments still open and a reply saves), `feed-actions` 8/8, `back-sheets` 6/6. The home feed and the Stack page still load threads with the Stack. **Full set on main (Dec 6, at 00c94a3, #116 to #119):** 55 suites; 54 passed, including `explore` 34/34, `sign-in` 79/79 and the database races (the test API now with the 1,000-row limit). `cards` 8b (20/21) read a search result's comments the moment the sheet appeared, before they had loaded (they load on open since #119); it now waits for them (branch `cards-8b-wait`), and `cards` passed 21/21 three times on main's build.

**12a. Like or save a Stack and return to it.** Add Like and Save, the Saved tab, and rollback if a write fails. Verify sign-in continuation, repeated taps, and visibility changes. Keep engagement data attached to a stable Stack ID.

**12b. Repost a Stack or undo a repost.** Connect the repost sheet, optional note, profile and Following. Verify a repost cannot expose non-Public content through discovery and that undo removes it. Use the same visibility rules on old reposts.

**12c. Comment and remove a comment.** Add the 150-character rule, author/Stack-owner deletion and five-second undo. Verify someone else cannot delete the comment and blocked users cannot interact. Use the same behavior wherever the spec shows comments.

**12c-1. Delete or remove a comment, with Undo, and the 150-character limit (owner, Dec 8).** Commenting is built; this adds removing one, as designed (spec: Comments on cards), and brings comments back to 150 characters. Decisions:
- Comments are up to 150 characters (owner, Dec 8; replaces the 500 of Dec 4). New comments and replies only: comments already longer stay as they are.
- Comments have replies now. A deleted comment with replies leaves a grey "Comment deleted" line with its replies under it (owner, Dec 8); one with no replies just disappears.

How it works:
- **Who.** Your own comments have a trash button, and so does every comment on your own Stack (next to the report flag on others' comments, once 22a is built). Nobody else sees one.
- **Where.** Everywhere comments show: the Stack page's comments sheet and the comments sheet on feed, Trending and search cards.
- **Confirm.** Tapping the trash turns the comment into an inline confirm: "Delete your comment?" with Delete and Cancel, or on your Stack "Remove @handle's comment? They won't be notified. You can also report it." with Remove and Cancel.
- **Undo.** The comment goes at once, the 💬 count drops, and a bar says "Comment deleted · Undo" (or "Comment removed · Undo") for 5 seconds. Undo puts it back as it was, in its place, with no new notification. After that it's gone for good.
- **Replies.** With replies, a "Comment deleted" line stays where it was, without its text or author, and the replies stay under it. When its last reply goes, the line goes too. Counts include replies, never the line.
- **150 characters.** The composer stops at 150, with "N left" from 120; Post stays off past it. The database refuses a new comment over 150, while comments already longer stay.
- **The database** (one migration, `20261214000000_comment_delete`, with its rollback): new comments and replies are refused over 150 characters (comments already longer stay). Deleting goes only through `delete_comment()`, for the comment's author or the Stack's author (the direct delete is gone): the comment row is removed at once and kept aside in a private table, which nobody reads, for Undo. `restore_comment()` puts it back as it was (same id, time, thread and notifications, nobody notified again), only for whoever deleted it and within 30 seconds. The app forgets it after its 5 seconds (`forget_deleted_comment()`), and anything older than a minute is cleared on every delete or Undo. Replies keep their deleted comment's id (the link to it is no longer a foreign key), and the app draws "Comment deleted" over them, so the deleted text and author aren't stored with the thread.

Checks:
- CD-1. The trash shows on your own comments and on every comment on your own Stack, in the Stack page's sheet and the cards' sheet; on someone else's comment on someone else's Stack, none.
- CD-2. The trash opens the inline confirm with the right words (yours: "Delete your comment?" · Delete; on your Stack: "Remove @handle's comment? They won't be notified. You can also report it." · Remove); Cancel leaves it as it was.
- CD-3. Delete: the comment goes, the 💬 count drops (sheet and bar), "Comment deleted · Undo" shows for 5 seconds; Undo brings it back in place (same text, time and replies) and the count back, with no new notification.
- CD-4. After 5 seconds it's gone for good: after a reload, for another account, and in the signed-out link page's count; Undo can no longer bring it back.
- CD-5. A comment with replies leaves "Comment deleted" with its replies under it; its text and author can't be read by anyone (the page or the API). Deleting its last reply removes the line too.
- CD-6. The database refuses deleting someone else's comment on someone else's Stack, deleting signed out, any direct delete (even of your own), and an Undo by anyone else or after the window. (`supabase/tests/comment_delete.test.sql`)
- CD-7. Blocked people still can't comment on each other's Stacks or see each other's comments.
- CD-8. A comment or reply is up to 150 characters: the composer stops at 150 and shows "N left" from 120; the database refuses 151 (as a direct insert too); a comment already longer than 150 still shows in full.
- CD-9. At 320 px the confirm and the Undo bar fit; Escape cancels the confirm.
- CD-10. Owner's phone check on the preview.
- CD-11. The comment's author and the Stack's author delete the same comment from their own sessions (also at the same moment in the database): both screens settle on it gone with the right count; whoever was second sees no Undo and no error; the count drops once. (`comment-delete.e2e.mjs`, `supabase/tests/comment_delete_concurrency.sh`)
- CD-12. Two deletes overlapping on a slow connection: the Undo bar is the latest deletion's for its full 5 seconds (an earlier one's answer or timer never ends it), Undo puts back the latest, and the earlier one stays gone.

Release: the migration goes to production first, after a read-only check of production and your go-ahead; then the merge.

**Status: built Dec 8 (branch `comment-delete`; migration `20261214000000_comment_delete`, on production Dec 8).** `supabase/tests/comment_delete.test.sql` passes (it failed on the earlier schema: a 151-character comment was saved); the rollback runs twice cleanly and the migration applies again after it. `comment-delete.e2e.mjs` 7/7 (CD-1 to CD-5, CD-8, CD-9; on the earlier app code CD-1 found no trash button); `stack-page` 9/9, `feed-actions` 8/8, `cards` 21/21, `explore` 34/34, `back-sheets` 6/6, `share-link-page` 14/14, `profile-scroll` 15/15, `picks` 44/44. Both new tests are in the full set. **On production (Dec 8, owner's go-ahead):** a read-only check first (last migration `20261213000000_buckets`; the comment rules, triggers and parent link as expected; nothing of this migration there; 1 comment, none over 150), then the migration and its history entry in one transaction; afterwards checked: direct deletes gone, the Undo store unreadable to anyone, the functions for signed-in people only, the 150 rule and the no-repeat-notification condition in place, the comment still there; the security advisor shows nothing new for signed-out people. **Owner's phone check (CD-10) passed Dec 8.** **Review fix (Dec 8): two concurrency cases.** (1) When the author and the Stack's author deleted the same comment, the database already settled it (the second delete finds it gone, the count drops once), but the second screen took "already gone" for its own delete and offered an Undo that couldn't work. (2) Deletes overlapping on a slow connection shared one Undo slot and timer: an earlier deletion's late answer took the bar, and its timer ended the latest one's early. Now "already gone" settles quietly, and each deletion gets a number: only the latest started owns the bar, its timer and what Undo puts back; an earlier one that answers late is final at once. New CD-11 and CD-12 failed on the earlier code (an Undo on the second screen; the latest window cut to 3.3 s, Undo putting back the earlier comment, and that one left undoable) and pass now; the database race (each order) passes in `comment_delete_concurrency.sh`. `comment-delete.e2e.mjs` 9/9, `comment_delete.test.sql` and the concurrency test pass; `stack-page` 9/9, `feed-actions` 8/8, `cards` 21/21, `explore` 34/34, `back-sheets` 6/6.

**13. Share update — retired Nov 29.** Do not implement this task. The v4 decision removes its editor actions, note, cooldown, banners and edit-driven feed/profile resurfacing. V8–V9 retire reachable paths while preserving stored history and prior ordering.

**14. Remix an eligible Stack — replaced Dec 5 by Duplicate (owner).** Do not build Remix. Instead you can duplicate your own Stacks, so a weekly collection doesn't start from scratch. The Remix button ("coming soon") and the "Allow others to remix your stacks" switch go; earlier remix data in the database is left as it is. (The earlier wording, for the record: Respect the creator’s toggle on the server. Copy supported fields into an independent draft with a freshly suggested theme and attribution. Count and notify only after publishing. Verify blocked, disabled and inaccessible originals cannot be remixed and attribution does not leak a source the viewer cannot open.)

**Duplicate, Dec 5: decisions and checks (written before coding; agreed with the owner).** Your own Stacks only. A duplicate copies everything: title (as "{title} (copy)", kept within 60), description, sections, picks with their notes, links and tags, theme, categories, city and who can see it; the picks get new ids, so the copy and the original are separate picks (buckets included). It's independent: no "duplicated from" line, no link back, and the original's likes, saves, comments, reposts and counts stay with it. No database change.
- DU-1: your own Stack's ⋯ on its page has Duplicate under Edit stack; your profile's press-and-hold sheet has Duplicate (Stacks list, Public or Private & Invite Only). Neither shows on someone else's Stack.
- DU-2: Duplicate opens the editor at Build with the copy: "{title} (copy)", the same description, sections, picks, notes, links and tags, and in Finalize the same theme, categories, city and who can see it.
- DU-3: nothing is saved until the first change (no draft appears, the original untouched); after a change it's an ordinary draft in Drafts at /drafts/{id}.
- DU-4: publishing it makes a new Stack with its own address; the original is unchanged (title, picks, counts); the copy has no remix link, no counts carried over, and its picks have new ids.
- DU-5: someone else's Stack id in the duplicate address opens a blank new Stack (nothing of theirs is copied); signed out, it asks to sign in like New.
- DU-6: the Remix button is gone from every Stack page (yours and others'), and the profile ⋯ menu has no "Allow others to remix your stacks"; Privacy keeps Show stack and follower counts and Blocked accounts.
- DU-8 (review fix): a pick is copied exactly, still as a pick under a fresh id: a heading naming a website ("Ramen at fuunji.jp"), its note, links and tags come through opening, saving and publishing unchanged (the site stays in the heading, no extra link); a line from before picks is converted as editing it would be. The original is untouched.
- DU-9 (review fix): a Stack with no stored theme keeps the theme it shows (the one its title suggests) in the copy, worked out before the title gains "(copy)", which could suggest another.
- DU-3b (owner's phone check, Dec 5): a duplicate left without a change (Exit, Back, or after going to Finalize and back) makes no draft and returns to where it was opened; changed and published, it leaves no draft behind.
- DU-10 (owner's phone check, Dec 5): in the profile's list view a long title wraps onto more lines instead of being cut short with "…".
- DU-11 (owner's phone check, Dec 5): an unchanged duplicate can't be published: Publish is faded and says "Change something first: this is still an exact copy."; a change made and then undone still counts as unchanged; any real change (the title, a pick, a Finalize setting) turns Publish on.
- DU-12 (review fix): the press that opens the profile's hold sheet ends without acting, however long it's held: held a second past the sheet opening and released with the finger over Pin to top, nothing is pinned and the sheet stays; the next tap counts at once (Duplicate opens the editor straight away). The keyboard works as before.
- DU-7 (phone): Duplicate from the Stack page and from a profile tile, then rename and publish, on a phone.

**Status: built Dec 5 (branch `duplicate-stack`, no database change).** `duplicate.e2e.mjs` 6/6 twice (DU-1 to DU-6); `profile-menu` 17/17 (the switch checks now use Show stack and follower counts; DU-6 there too), `profile-hold` 9/9, `profile-tabs` 47/47, `profile-select` 7/7, `profile-pins` 5/5, `picks` 44/44, `feed-actions` 8/8, `stack-page` 9/9, `edit-publish` 14/14, `back` 16/16. Found on the way: with the taller hold sheet, the finger lifting after a touch hold landed on Pin to top and pinned the Stack (`profile-hold` H-1 caught it); the hold sheet now ignores the release of the press that opened it (DU-12; at first a 450 ms timer, replaced in review). **Review fix (Dec 5):** the copy's picks lost their ids, so the editor took them for older lines and converted them ("Ramen at fuunji.jp" became "Ramen at" plus a fuunji.jp link); now each pick keeps everything under a fresh id and stays a pick, while a line from before picks is still converted as editing does. A Stack with no stored theme now keeps the theme it shows, worked out from its title before "(copy)" is added. New DU-8 and DU-9 failed on the earlier code and pass now; `duplicate.e2e.mjs` 8/8 twice, `drafts` 32/32, `build-typing` 16/16, `picks` 44/44. **Owner's phone check (Dec 5):** a duplicate left untouched was saved as a draft on Exit or Back (the editor keeps a new Stack with content), which also left drafts behind next to a published copy; now a duplicate isn't the person's to keep until its content changes (DU-3b). In list view a long title now wraps instead of being cut short (DU-10), and the hold hint lists Duplicate. DU-3b, DU-4's no-draft-left check and DU-10 failed on the earlier code and pass now; `duplicate.e2e.mjs` 10/10 three times; `profile-hold` 9/9, `drafts` 32/32, `build-typing` 16/16, `back` 16/16, `profile-tabs` 47/47, `profile-drafts` 7/7. **And (owner, Dec 5):** an unchanged duplicate could be published again and again, making identical Stacks; Publish now waits for a change (faded, "Change something first: this is still an exact copy."), and a change undone counts as unchanged (DU-11, which failed on the earlier code). `duplicate.e2e.mjs` 11/11 twice; `publish-feedback` 9/9, `publish-checks` 18/18, `finalize` 23/23, `edit-publish` 14/14, `drafts` 32/32, `published` 9/9. **Review fix (Dec 6):** the hold sheet's 450 ms timer is gone: the press that opened it no longer counts as a tap however long it's held, and the first fresh press counts at once (keyboard as before). DU-12 failed on the timer (held a second, released over Pin to top: pinned) and passes now; `duplicate.e2e.mjs` 12/12 twice; `profile-hold` 9/9, `profile-pins` 5/5, `profile-select` 7/7. Phone check (DU-7) again. **Owner's phone check passed; merged Dec 6 (#115). Full set on main (Dec 6, at e577703): 55 suites, all passed.**

## Phase 4 · Bucket list — back Dec 4

**Buckets are back (owner, Dec 4; handoff "Buckets: bucket list, bucket tiles, bucket page", checked against main at 8f11f7d).** This reverses the Nov 30 removal; its checks R-1 to R-3 no longer apply. The model is simpler than the one removed: **no statuses, no times, no per-pick Pin button.** An item is **to do** or **done**.

**Model.** A **bucket** belongs to its owner and has a name (1–40), an emoji, a colour (one of the 6 Stack theme colours), who can see it (Public, Invite Only or Private; **Private by default**) and a slug from its name (`/{handle}/buckets/{slug}`, set when it's created and kept on renames, so links don't break; `unsorted` is never a bucket's slug). A **bucket item** is one of the owner's picks: the pick's stable id and its Stack, a **copy taken when it's added** (heading, note, tags, link, Stack title, author's first name), when it was done (or not), and its place. A pick is in **at most one** of your buckets; adding it again **moves** it. Buckets list newest first; items to do before done, then by place. **Unsorted** is a built-in Private bucket with no row of its own (items with no bucket); deleting a bucket moves its items there ("Bucket deleted. Its picks moved to Unsorted."), and it shows only when it has items. "buckets" stays a reserved username.

**Decisions (owner, Dec 4).**
- Home follows the design: the header has the wordmark and "✅ N done" (it toggles the done history; "✅ Buckets" goes back), then the Bucket list with its row of tiles, then "Stacks" with a For you | Following toggle, then the feed. The For you ▾ menu goes.
- Q-1: someone's profile gets a **Buckets** tab when they have Public buckets (Stacks · Buckets · Connect); their Public buckets show as tiles, without New bucket. Invite Only buckets are by link only.
- Q-2: signed out, Home has no bucket section.
- "Invite Only", not "Unlisted", for buckets too (the Stacks' word since Nov 30); stored as `unlisted`.
- An item always shows its copy from when it was added, even if the author edits the pick. If the author removes the pick, the item stays, marked "No longer in this Stack"; if the Stack is deleted or you can't open it, "Stack no longer available". Someone else viewing your bucket never sees anything of a Stack they can't open: just the pick's heading, with no link.
- Wording: say **bucket**, never "list", in bucket UI; never "pin" for adding a pick.

**Plan (four PRs, in order).**
1. **Database and docs** (this): the two tables, their rules, the functions every change goes through, database tests. Production needs the owner's go-ahead, after a read-only check; the database goes first.
2. **Bucket page, New/Edit bucket sheet, Profile › Buckets** (the owner's grid and the visitor's tab).
3. **Adding picks on the Stack page**: Save asks (Save Stack / Choose picks), hold a pick for its menu, select mode, the choose-bucket sheet (with an inline New bucket), the 🪣 marks; signed out, sign-in first.
4. **Home**: the header, the row of tiles, the empty box, done history, the For you | Following toggle.

**Checks (written before coding).**
- B-1: a Stack page pick has no bucket button. Holding it 450 ms opens the menu, and its link doesn't open.
- B-2: Save on a Stack page asks (Save Stack / Choose picks). Feed Save doesn't ask.
- B-3: select 2 picks → Add 2 to bucket list → choose → toast "2 picks added to …". Both show 🪣 under their numbers.
- B-4: adding a pick that's already in another bucket moves it (one row, toast "Moved to …").
- B-5: Home shows one row of 112 px tiles that scrolls sideways, with New bucket last. Tiles don't wrap.
- B-6: Profile › Buckets shows 3 tiles per row, with New bucket last for the owner only; a visitor sees a Buckets tab with only Public buckets, and none when there are none.
- B-7: bucket page: ticking moves a row from To do to Done and updates both counts, the tile's "N left · N done", and Home's progress. ✕ removes the row.
- B-8: a visitor can open a Public or Invite Only bucket by link but can't tick or remove anything. A Private bucket says Not available.
- B-9: deleting a bucket moves its items to Unsorted, which shows as a tile.
- B-10: an item whose Stack was deleted still shows its copy and "Stack no longer available"; one whose pick was removed, "No longer in this Stack".
- B-11: signed out, every bucket action opens sign-in, then continues.
- Database (PR 1):
  - BD-1: a new bucket is Private by default and gets a slug from its name, unique per owner (`-2`, `-3`, …; never `unsorted`); name 1–40, one of the 6 colours, a short emoji; renaming keeps the slug.
  - BD-2: only the owner writes, and only through the functions (no direct inserts, updates or deletes on either table, for anyone).
  - BD-3: bucket rows: the owner sees all of theirs; anyone (signed out too) sees Public and Invite Only ones, not when one has blocked the other; Private ones are the owner's only. Items aren't readable directly by anyone but their owner.
  - BD-4: adding picks takes the copy on the server from the Stack as it is (heading, note, tags, first link, Stack title, author's first name); you can only add picks of a Stack you can open, and only picks it has; adding one already in another bucket (or Unsorted) moves it, keeping whether it's done; new items go to the end; the result says how many were added and moved.
  - BD-5: done and to do, remove (yours only), and a new order (exactly that bucket's items) work, and nothing else.
  - BD-6: deleting a bucket moves its items to Unsorted, after any already there, keeping whether they're done.
  - BD-7: a Stack deleted: its items stay, from their copy, marked unavailable; a pick removed from its Stack: marked "no longer in this Stack"; a Stack that became Private or blocks the viewer: unavailable to them.
  - BD-8: a bucket's page for someone else gives the bucket and its items, and for an item whose Stack they can't open only the pick's heading (no Stack, author, note, tags or link); a Private bucket or Unsorted gives nothing to anyone but the owner.
  - BD-9: the tiles: for the owner, every bucket newest first with "N left · N done", and Unsorted when it has items; for anyone else, only Public buckets.
  - BD-10: two adds of the same pick at once leave one item; two adds to one bucket at once give different places.

**Status: PR 1 built Dec 4 (branch `buckets-db`).** Migration `20261213000000_buckets.sql` with its rollback; release steps and the read-only production preflight in `docs/buckets-db-release.md`. `buckets.test.sql` passes on a fresh database and on the e2e one (BD-1 to BD-9); `buckets_concurrency.sh` passes (BD-10). These are new functions, so instead of an older build, each guard was broken on purpose: visitors given the whole copy, items readable by anyone, and no owner lock; BD-8, BD-3 and races 1 and 3 failed, then passed again with the migration re-run (also showing it re-runs cleanly). Rollback, rollback again and re-apply are clean. **Review fix (PR #110):** `can_open_stack` is null, not false, for someone signed out on a Private Stack (its first test, `author_id = auth.uid()`, is null), so `not can_open_stack(…)` let a signed-out visitor see the whole copy of such picks on a Public or Invite Only bucket. Every permission check now needs an explicit yes (`can_open_stack(s) is not true` rejects; the block checks use `is false` / `is not false`). New BD-8b: signed out, a Public and an Invite Only bucket with picks from Private Stacks (the owner's own, and someone else's made Private after they were added) give each item only its id, place, done, heading and "unavailable" (no note, tags, link, Stack id, path or title, or author); it failed on the earlier migration (the full copy, state "ok") and passes now, on three fresh databases and the e2e one; the races pass on both; rollback twice and apply twice are clean. Production: applied Dec 4 with the owner's go-ahead; tables, policies, privileges and migration history verified (`docs/buckets-db-release.md`).

**PR 2 checks (written Dec 4, before coding).** The bucket page, the New/Edit bucket sheet and Profile › Buckets; adding picks (PR 3) and Home (PR 4) come later, so a new bucket starts empty here. Each is an end-to-end test against a disposable database unless it says phone.
- BP-1 (B-6): Profile › Buckets, owner: a 3-column grid of square tiles, newest first, each in its colour with its emoji, name (2 lines at most) and "N left · N done", then the dashed ＋ New bucket tile last. No buckets: only the New bucket tile. Unsorted shows as a tile (🗂️) only when it has items. Tapping a tile opens its page.
- BP-2: New bucket: the sheet opens with "Name your bucket", Private chosen, the next colour in turn, 16 emoji and 6 colours; Create bucket is faded until the name has text. Creating adds the tile and shows it at once; the bucket is Private unless another choice was made. Back or the backdrop closes the sheet without creating anything.
- BP-3 (B-6, Q-1): a visitor's profile shows Stacks · Buckets · Connect only when the owner has Public buckets, and the tab shows only those (no New bucket); Invite Only and Private ones never appear. With none, the tabs stay Stacks · Connect. Signed out the same.
- BP-4: the bucket page at /{handle}/buckets/{slug}: the band in the bucket's colour with its emoji wallpaper, Back, "✅ BUCKET LIST", the name, the owner; the progress bar and "N to do · N done"; TO DO · N and DONE · N cards (an empty one hidden; "🎉 Everything here is done." when only done items; "Nothing in this bucket yet." when empty). No tab bar. An old username forwards to the current one.
- BP-5 (B-7): the owner ticks a row: it moves from To do to Done and both counts and the bar change; unticking moves it back; ✕ removes it with "Removed from your bucket list". After a reload the changes are still there, and Profile › Buckets shows the new "N left · N done".
- BP-6 (B-8): a visitor (signed in or out) opens a Public or Invite Only bucket by its link: no Edit, no copy link button, no ✕, the tick read-only; a row whose Stack they can open has › and opens it. A Private bucket, a deleted one, or someone else's Unsorted shows "Not available" / "This bucket is private or was deleted."
- BP-7 (B-10): an item whose Stack was deleted shows its saved copy with "Stack no longer available" (no link); one whose pick was removed, "No longer in this Stack"; a visitor sees only the heading of an item from a Stack they can't open.
- BP-8: Edit (owner): the pill "{🌐 Public | 🔗 Invite Only | 🔒 Private} · Edit" opens Edit bucket with the name, emoji, colour and who can see it filled in, and Items · N (To do, then DONE). ↑ ↓ move an item within its group, ✕ marks it removed ("N removed · saved when you tap Save"); Save keeps all of it (the page shows the new name, colour and order; the address stays the same). Back or the backdrop discards the changes.
- BP-8b (review fix): a Save whose first steps went through but a later one failed (an item removed, then the rename refused) keeps Edit bucket open with the error, the new name and the other pending changes; Save again finishes only what's left (the removal isn't sent twice) and the page shows the result. Closing it after such a failure instead shows what was saved (the item gone, the old name).
- BP-8c (review fix): Back while a Save is still on its way, then Edit again and type a new name: when the first Save finishes it doesn't close the new sheet or change what's typed in it; the page behind shows what that Save committed, and the new sheet saves normally.
- BP-9b (review fix): a Delete still on its way when Edit bucket closes: the bucket is deleted all the same; if you're still on its page you land on Profile › Buckets, but a page you've opened since stays open.
- BP-9 (B-9): Delete bucket asks once more ("Tap again to delete"); then the bucket goes, its items move to Unsorted, the toast says "Bucket deleted. Its picks moved to Unsorted." and Profile › Buckets shows the Unsorted tile.
- BP-10: the copy link button copies the bucket's address ("Link copied"); the footnote reads "This is what visitors see. Unsorted stays private." (Public), "Only people with the link can see this." (Invite Only) or "Only you can see this bucket." (Private), with the address under it when it isn't Private.
- BP-11 (phone): tiles, the bucket page and both sheets at phone width: nothing cut off or overlapping, the sheet scrolls with its button reachable, the page scrolls as the page.
- Wording: "bucket", never "list", in bucket UI; "Invite Only", not "Unlisted".

**Status: PR 2 built Dec 4 (branch `buckets-page`).** `buckets-page.e2e.mjs` 11/11 (BP-1 to BP-10, with BP-4b for an old username); `profile-tabs` 47/47 (P2-4 now finds the New bucket tile), `profile-visitor` 9/9, `links` 9/9, `stack-page` 9/9. A bucket's page has no tab bar; `/{handle}/buckets` (two parts) is still a Stack's address. Until PR 3 the visitor footnote is only "Tap a pick to open its Stack." (the Save / press-and-hold hint comes with those buttons). Owner's phone check (BP-11) passed Dec 8. **Review fix (PR #111, Dec 5):** a Save that failed partway (removal saved, rename refused) refreshed the page, which remounted it and closed Edit bucket, losing the error and the unsaved changes. Now the sheet stays open with everything pending, Save again sends only what's left, and the page reads the bucket again when the sheet closes (after success or dismissal); the page is keyed by the bucket, not its data. New BP-8b failed on the earlier code (the sheet gone, the new name lost) and passes now; `buckets-page.e2e.mjs` 12/12 twice, `buckets.test.sql` passes. **Review fix 2 (PR #111, Dec 5):** a Save still on its way when Edit bucket closed could, on finishing, close a newly opened Edit sheet (sheets share their Back mark) and lose what was typed in it. A sheet that has closed now leaves the screen alone: its late answer sends nothing more, shows no toast and only has the page show what committed (New bucket and Delete bucket the same). New BP-8c failed on the earlier code (the new sheet closed, its name gone) and passes now; `buckets-page.e2e.mjs` 13/13 twice, BP-8b included. **Review fix 3 (Dec 5):** a Delete finishing after its sheet closed always went to Profile › Buckets, even from a page opened since. It now does so only from that bucket's own page. New BP-9b failed on the earlier code (Explore replaced by Profile) and passes now; `buckets-page.e2e.mjs` 14/14 twice.

**PR 3 checks (written Dec 5, before coding).** Adding picks on the Stack page (B-1 to B-4, B-11). End-to-end against a disposable database unless it says phone.
- AP-1 (B-1): a pick has no bucket button. Holding it 450 ms (on its text or its link pill) opens a menu titled with its heading and "from {Stack title}", and its link doesn't open. Right-click does the same.
- AP-2 (B-2): Save on the Stack page opens "Save" (Save Stack / Choose picks for my bucket list / Cancel); Save Stack saves it ("Saved"); then the sheet is "Saved" with Unsave Stack ("Removed from Saved"). The feed card's Save still saves at once, with no sheet.
- AP-3 (B-3): Choose picks enters select mode: every pick gets a round checkbox, the bar says Cancel · "Tap picks" · a faded "Add to bucket list"; tapping 2 picks tints them and says "2 selected" / "Add 2 to bucket list"; that opens "Add 2 picks" "from {Stack} by {first name}" with your buckets as pills; adding says "2 picks added to {emoji} {name}", select mode ends and both picks show 🪣 under their numbers. The items carry the server's copy.
- AP-4 (B-4): holding a pick that's in a bucket says "In your bucket list · {emoji} {name}" with Change bucket, Select more picks and Remove from bucket list; Change bucket opens with that bucket chosen and "Save · …"; choosing another moves it ("Moved to …"; still one item).
- AP-5: Remove from bucket list removes it ("Removed from your bucket list") and its 🪣 goes.
- AP-6: ＋ New bucket in the sheet turns into a name field ("e.g. 2026 Concerts"); Enter creates a Private bucket, chosen, with an emoji and colour from its name; adding goes there. With no buckets the button says "Pick a bucket" and is off.
- AP-7: the sheet starts on the pick's bucket, else the one you used last, else the first. Select more picks from the menu starts select mode with that pick ticked (when it isn't in a bucket yet).
- AP-8: Back leaves select mode, and closes the menu and sheets first, without leaving the Stack.
- AP-9 (B-11): signed out, Save says "Sign in to save stacks." and holding a pick "Sign in to add picks to your bucket list."; after signing in, the Save sheet or the pick's menu opens.
- AP-10: 🪣 shows only on the Stack page and only for your own items (another account sees none; the feed card has none).
- AP-11: the bucket page's visitor footnote is now "Tap a pick to open its Stack. Save it or press and hold it there to add it to your own bucket list."
- AP-13 (review fix): a New bucket still being made when the chooser closes is made once and joins your buckets; a chooser opened meanwhile stays open and as it was (its choice, no name field) and gains the bucket; reopening the chooser lists it.
- AP-12 (phone): holding a pick on a phone opens the menu without the browser's own link or text menu; select mode and the sheets fit at phone width.

**Status: PR 3 built Dec 5 (branch `buckets-add`).** `buckets-add.e2e.mjs` 11/11 twice (AP-1 to AP-11); `buckets-page` 14/14, `stack-page` 9/9, `feed-actions` 8/8, `finalize-preview` 12/12. Select mode keeps the action bar pinned (no slide away), the 🪣 hangs under the number without changing the row's height, and a late add after the sheet closed only refreshes the marks. Full set for PR 2 and PR 3 together (Dec 5, at 74edfe5): 53 suites, all passed, including `buckets-page` 14/14, `buckets-add` 11/11, `sign-in` 79/79, the database tests and the bucket races. Owner's phone check (AP-12) passed Dec 8. **Review fix (Dec 5):** a New bucket made in the chooser that finished after the chooser closed was dropped from your list until something else reloaded it; it now joins the list (once, for the account that made it) without touching a chooser opened since, and the page's buckets clear on a change of account. New AP-13 failed on the earlier code (the bucket made but missing from the chooser) and passes now; `buckets-add.e2e.mjs` 12/12 twice, `stack-page` 9/9.

**PR 4 checks (written Dec 5, before coding; the owner: "go with the images", screens 01–03).** Home. End-to-end against a disposable database unless it says phone.
- HM-1 (B-5): signed in with buckets, Home keeps its usual "stack." wordmark and has no done button (owner, Dec 5); then "✅ Bucket list", "N to do · N done", a progress bar with "done / total"; then one row of 112 px tiles in bucket order (Unsorted when it has items), New bucket last, that scrolls sideways and doesn't wrap. A tile opens its bucket page.
- HM-2: New bucket on Home opens the New bucket sheet; the bucket appears in the row.
- HM-3: no buckets and nothing done: instead of tiles, just the small ＋ New bucket square (112 px) with beside it "Open a Stack and tap 🔖 to choose picks, or press and hold a pick. Check it off when you do it, or remove it." (owner, Dec 6; was a dashed box). The square opens New bucket.
- HM-4: dropped (owner, Dec 5): no "✅ N done" button, so no done history on Home. Done items stay on each bucket's page.
- HM-5 (B-7): ticking on a bucket page and coming Back updates Home's counts and the tile.
- HM-6: "Stacks" with a For you | Following toggle replaces the For you ▾ menu; switching shows that feed, as before.
- HM-7 (Q-2): signed out, Home has no bucket section; the Stacks heading and toggle stay.
- HM-9 (review fix): Home's buckets belong to the account signed in now: switching accounts on an open Home clears the last account's tiles at once, and answers for an earlier account or request are dropped (a failed one keeps the new account's own). With the first account's request held and the second's failing, none of the first account's bucket names or counts ever show.
- HM-8 (phone): the row scrolls sideways with snap and no scrollbar, edge to edge; the header and sections fit at phone width; Back to Home keeps the feed's place.

**Status: PR 4 built Dec 5 (branch `buckets-home`).** `buckets-home.e2e.mjs` 7/7 (HM-1 to HM-7); `cards` 22/22 and `share-update` 4/4 (now use the toggle), `feed-actions` 8/8, `tap-to-top` 2/2, `page-scroll` 4/4, `nav-float` 5/5, `buckets-page` 14/14. Built from the images (owner, Dec 5), with no buckets the how-to box shows. **Owner's change (Dec 5):** the usual "stack." wordmark (no 🎉) and no "✅ N done" button, so no done history on Home (HM-4 dropped). `buckets-home.e2e.mjs` 6/6 after it. **Review fixes (Dec 5):** Home's tile row had the class name `.row`, already a bucket page's item row, and overrode it (sideways scrolling, edge padding); it's `.homeRow` now and the bucket page's rows, ticks and ✕ are as in PR 2 (`buckets-page` 14/14, screenshot checked). Home's buckets are scoped to the account signed in now (HM-9): on the earlier code, after switching accounts with the first account's request held and the second's failing, the second account saw all of the first's bucket names and counts; now none show. `buckets-home.e2e.mjs` 7/7 twice. **Full set on main (Dec 5, at 39026c1, all four bucket PRs):** 54 suites; 52 passed on the first pass, including `buckets-page` 14/14, `buckets-add` 12/12, `buckets-home` 7/7, `sign-in` 79/79 and the bucket races. `profile-tabs` (P2-3, 46/47) and `profile-retire` failed on timing, not on code the bucket PRs touched, and passed on rerun; both made reliable Dec 5, branch `e2e-flakes` (the tab row is read once it has stopped scrolling; an old `/s/{id}` link is opened once Exit's own navigation has finished, and a first load cut short by its forward is tried once more). Owner's phone checks (AP-12, HM-8) passed Dec 8.

**Bucket check on the Stack page (owner, Dec 9).** A pick in your bucket list shows a check in place of its number or bullet, instead of the small 🪣 under the number. The check is a 20 px circle in the Stack's theme colour with a 1.5 px ink border and an ink ✓, in the number's slot. Nothing else on the pick changes. Stack page only: feed cards, share images and the link page keep plain numbers. Checks:
- BC-1. A pick in your bucket shows the theme-coloured check instead of its number; its neighbours keep theirs and numbering doesn't shift (04 still says 04); no 🪣.
- BC-2. Add to bucket list and Change bucket show the check at once; Remove from bucket list brings the number back, without a reload.
- BC-3. The circle is the Stack's colour: pink on a pink Stack, yellow on a yellow one; a bulleted pick shows the check in place of its bullet.
- BC-4. Select mode shows the selection circles, not checks.
- BC-5. A screen reader reads "In your bucket list" for that pick; signed out, or for another account, plain numbers.
- BC-6. Owner's phone check on the preview.

**Choosing picks shows what's already in (owner, Dec 9).** In "Choose picks for my bucket list", picks already in your bucket list start ticked; unticking one removes it when you confirm. The Save button stays as it is (red when the whole Stack is saved, with everyone's count). Checks:
- SC-1. Choose picks with a pick already in your bucket list: it starts ticked, "1 selected", and the button is the faded "Add to bucket list" until something changes.
- SC-2. Unticking it: "Remove 1 from bucket list"; that removes it ("Removed from your bucket list"), select mode ends and its number is back.
- SC-3. Unticking one and ticking another: "Add 1 to bucket list" opens the bucket chooser; adding says "1 pick added to … · 1 removed", and only the new one is in the bucket list.
- SC-4. Unticking one and adding another when the removal fails: the toast says the add worked and the removal didn't ("… added to … · Couldn't remove 1. Try again."); select mode stays with only the removal pending ("Remove 1 from bucket list"), and trying again removes it without adding anything twice.
- SC-5. Choosing picks while your saved picks are still loading: taps wait ("Loading your picks…"), so a saved pick tapped early shows ticked once they arrive and is never both added and removed.
- SC-6. If reading your saved picks fails, select mode says "Couldn’t load your picks" with Try again (no add button) and taps wait; Try again from the same chooser reads them, a saved pick shows ticked and can be unticked.
- AB-1 (owner, Dec 9). The bucket chooser's Add / Save button: centred text, black with a lighter offset shadow (owner: keep it black); pressing it sinks it into its shadow, and it stays pressed in while adding.
- NB-1 (owner, Dec 10). With no buckets, choosing picks then ＋ New bucket: once a name is typed, the main button says "Add to {emoji} {name}" and tapping it (no Enter needed) makes the Private bucket and adds the picks; before a name, it says "Name your bucket" (off).
- CB-1 (Dec 10). One destination at a time: tapping an existing bucket closes the new-bucket field (dropping a typed name) and the button adds to that bucket.
- CB-2 (Dec 10). While the new-bucket field is open, no bucket shows as chosen; with it empty the button is "Name your bucket" (off), even if a bucket was chosen before.

**Status: built Dec 9 (branch `bucket-check`, no database change).** `buckets-add.e2e.mjs` 22/22 (BC-1 to BC-5 and SC-1 to SC-6 added; SC-4 to SC-6 failed on the earlier code: a failed removal ended select mode with no retry, an early tap counted a saved pick as new, and a failed read left "Loading your picks…" with no way out; AP-7 now expects the picks already in your bucket list ticked too); `stack-page` 9, `profile-scroll` 15, `buckets-page` 14.

**Feed card height (owner, Dec 10; branch `feed-card-280b`).** Feed cards stop at 280 px instead of 515 px; nothing else changes (Finalize's preview keeps 515 px; #135 was reverted in #136 for also changing that). `feed-actions` 8/8 (FA-3 at 280 px, fails on the earlier code), `cards` 21/21, `finalize-preview` 12/12, `settings-panels` 14/14; screenshots show links unchanged.

**Link page links as chips (owner, Dec 10; branch `link-page-chips`).** Signed out, the link page shows each pick's links as chips under its note (the domain with the link icon, as on the feed and the Stack page), not the round ↗. Check S-7 (updated): the chips read limantour.com.mx and departamento.mx, open in a new tab with nofollow noopener noreferrer ugc, and there is no ↗. Share images still show no links.

### Edit screen, Dec 10 (owner; handoff in `project/party-mode/editor-dec10/`, checked against main at abff7f2)

The handoff's sections 1 and 3–9 apply as written. **Its Undo (section 2) is replaced by Undo and Redo below** (owner, Dec 10). Same editor for a new Stack and for editing a published one: editing a published Stack saves to its edit draft, so nothing here changes the live Stack until Publish changes.

**Decisions (owner, Dec 10).**
- Undo/Redo: up to **30 steps** per editing session. Typing groups into bursts: a burst ends after a 1 s pause, on moving to another field, or with any other action. Each completed action is one step: add, delete or move a pick or section; switch list type; edit a link; add or remove a tag. Undoing a delete brings back the whole pick or section (text, note, links, tags) in its place.
- What's in it: the title, the description and everything on Build. Finalize's choices (theme, privacy, category, location) aren't.
- Autosave never adds a step or clears history; undo and redo save like any edit. A new edit after Undo clears Redo. History is for this Stack only and starts fresh on leaving or reloading the editor (saved content stays). Undo and redo keep the content limits.
- After undo or redo the screen scrolls to what changed and opens it, with the cursor where it was.
- Undo and Redo sit in the toolbar (icon buttons with labels for screen readers, disabled when there's nothing to undo or redo). The toolbar can also be opened when nothing is open: a toolbar button in the top row. Reorder mode's bottom bar has Undo and Redo too.
- Desktop: Ctrl/⌘+Z undoes, Ctrl/⌘+Shift+Z and Ctrl+Y redo, everywhere in the editor, text fields included (one history, not the browser's own).
- The toasts' own Undo ("Item deleted · Undo", "Switched 2 lines above to bullets · Undo") stays and uses the same history.

**Order (one PR each, each with a preview and phone check).**
1. **ED-A · Toolbar at the top** (handoff § 1): it replaces Exit / Save draft while a pick or heading is open, follows the visible top (`visualViewport`), Done at its end, the closing rules (title, description, empty space judged by `pointerdown`). New: a toolbar button in the top row opens it with nothing open (Section adds a section at the end; Numbered, Link and Tags need an open pick; Reorder, Undo and Done work). Today's one-step Undo moves with it.
   **Status: built Dec 10 (branch `editor-toolbar-top`, no database change).** The toolbar is in the top row while a pick or heading is open, or once opened with the top row's toolbar button (with nothing open, Section adds a section at the end and Numbered / Bulleted a pick, as before; Link and Tags need an open pick). Done closes everything. Tapping the title, the description or empty space closes it, an empty pick too (judged by where the finger went down). The top row follows `visualViewport`. A new Stack's empty pick is no longer open at the start (E-1), so the editor opens with Exit / Save draft. While the toolbar is up the save status stays for screen readers, and a failed save shows under the toolbar with Retry. The ⌄ Hide toolbar and "Formatting" buttons are gone. New `editor-toolbar.e2e.mjs` 5/5 (E-1, E-2, E-3, ED-A1, ED-A2: fits 375 wide, scrolls sideways at 320 with Done in place); E-1 fails on the earlier code. Editor suites updated for the closed start and the toolbar's place, and passing: `picks` 44, `build-typing` 16, `drafts` 32, `finalize` 23, `publish-checks` 18, `location` 11, `published` 9, `reorder` 13, `links` 10, `edit-publish` 14, `profile-retire` 4, `profile-drafts` 7, `back` 16, `finalize-preview` 12. E-14 (the keyboard on a phone) is a phone check.
   **Phone check fixes (Dec 10).** (1) An empty heading made from an empty pick turns back into a pick in its place when Numbered or Bulleted is tapped; no blank heading is left (ED-A3). (2) With the keyboard up, the editor is pinned to the visual viewport and cut to its height, so the toolbar stays at the top of the screen and the field being typed in stays in view below it; this replaces moving the top row down, which covered the field (E-14, simulated in the test). (3) The top row is Exit · a wide toolbar pill in the middle · Save draft, which reads "Saved just now" for 5 s after a save; the status text is kept for screen readers only, and a failed save takes Save draft's place with Retry (ED-A4). `editor-toolbar.e2e.mjs` 8/8; ED-A3, ED-A4 and E-14 fail on the earlier code.
   **Phone check fixes 2 (Dec 10).** (1) Return from a heading goes to its subheading, and one Return in the empty subheading opens a new pick, even when an iPhone marks that Return as composing (caps on); a composing Return in an empty field is Return, since nothing is being composed (ED-A5; V2-10b updated). (2) With the keyboard up, the field being typed in is kept in the middle of the space between the toolbar and the keyboard (centred on moving to a field, re-centred once it drifts out of the middle half). (3) The page is held still while the keyboard is up, and the editor's place is checked every frame, since iOS reports the view moving late; the toolbar stays at the top (E-14 now also moves the view without an event). `editor-toolbar.e2e.mjs` 9/9, `build-typing` 16; ED-A5 and E-14 fail on the earlier code; `picks`, `drafts`, `finalize`, `reorder`, `location`, `back` pass.
2. **ED-B · Undo and Redo** (above), replacing `lastRemoval`.
3. **ED-C · Numbered ⌄ menu and Reorder mode** (§ 3, § 4), recording into the history.
4. **ED-D · Sections behave like picks** (§ 5, § 6, § 7): one empty pick to start, blank headings pruned, Backspace into the heading, Section above or below by cursor, trash cans, the heading bubble, moving an open pick.
5. **ED-E · Tags panel** (§ 8).
6. **ED-F · Location in Finalize** (§ 9): the 4th tab, 📍 city at the bottom of the preview card.

**Checks.** The handoff's E-1 to E-14 (E-8 replaced by U-1 to U-12), plus:
- ED-A1. With nothing open, the top row has a toolbar button; it opens the toolbar in place of Exit / Save draft; Section there adds a section at the end; Done closes it.
- U-1. Type "Fuunji", pause, type " ramen": Undo removes " ramen", Undo again removes "Fuunji"; Redo brings each back in turn.
- U-2. Type in one pick, move to the next and type: Undo undoes the second field's typing first, and puts the cursor there.
- U-3. Delete a section heading with picks under it (trash or Backspace), then Undo: the heading comes back with its text in its place, its picks under it again.
- U-4. Delete a pick with a note, two links and two tags, then Undo: it's back in place with all of them.
- U-5. Move a pick and a heading (arrows, drag), then Undo each, then Redo each.
- U-6. Add and remove a tag, add and edit a link: each is one step.
- U-7. 31 steps: Undo goes back 30, then is disabled. Undo and Redo are disabled (and announced as such) when there's nothing to undo or redo.
- U-8. After Undo, a new edit clears Redo.
- U-9. Autosave runs during all of this: it adds no steps and leaves Undo/Redo as they were; after Undo the saved draft matches the screen (read back from the database).
- U-10. Editing a published Stack: Undo/Redo change only its edit draft; the live Stack is unchanged until Publish changes.
- U-11. Ctrl/⌘+Z, Ctrl/⌘+Shift+Z and Ctrl+Y work, in a text field too; the browser's own undo doesn't run.
- U-12. Reload the editor: history starts empty and the content is what was saved.
- U-13 (phone). Undo and Redo in the toolbar are easy to hit at 375 px and the toolbar still fits.

## Phase 5 · Conversation, sharing and account controls

**18. Read Inbox activity.** Show the spec’s implemented event types, unread counts, filters and Mark all read. Connect real events from earlier slices. As new features land, add their event at the point the action succeeds. Test recipient-only access, deduplication, self-notification exclusions and links to content no longer visible.

**18b. Party Mode look for Inbox, the sign-in screens and Edit profile (Dec 6).** Styling only; what each screen does, its labels and its data stay the same. Checks, at 390 px against the design file (`project/party-mode/create-flow-v4/design/Stack App - Party Mode.dc.html`):
- IN-1. Inbox header: cream, "Inbox" in the display font (22 px, heaviest weight), Mark all read in pink, a 2 px ink rule under the header.
- IN-2. Filters All, Comments, Likes, Saves, Reposts (Remixes, Pins and Asks stay retired): the chosen one pink with cream text, the others outlined with a hairline.
- IN-3. Rows: unread ones light pink with a pink dot; the avatar's initials on a pink tint; the small type badge ink with a cream ring; the comment snippet in a cream box.
- IN-4. Signed-out screens (Profile, Inbox, Settings, Account, Create): title in the display font, the "Sign in / Create account" button ink with cream text.
- IN-5. Sign-in sheet: focusing Username shows only the pink ring (no orange ring inside it).
- IN-6. Edit profile: a cream sheet with a 2 px ink top edge; Cancel · Edit profile · Save across the top (Save in pink); the initials avatar with an ink border and offset shadow; white fields with a hairline border, pink when focused; the error under the fields; Sign out kept at the bottom. Saving, a refused username and Back work as before (P1a-3, P1a-6, P2-7).
- IN-7. No Messages tab: messages are Task 20, not built.
- IN-8. Owner's phone check on the preview.

**Status: built Dec 6 (branch `party-inbox-auth`, styling only, no database change).** IN-1 to IN-7 checked on screenshots at 390 px; `profile-menu` 17/17, `profile-tabs` 47/47, `cards` 21/21, `settings-panels` 14/14, `sign-in` 79/79. Owner's phone check (IN-8) passed Dec 6.

**19. Asks — retired Nov 30 (Profile v2 Q1).** Do not build Ask records, AskCard, Ask sheet, Past asks, answering entry points, private-answer warning, ask Activity or answer-notification settings. Verify their absence in Profile v2 P13 and retire any implementation that has landed since the integration trace.

**20. Send a pick or message.** Start with the text thread and participant-only read/write access, then add pick cards and Pin it in a separate diff. Verify recipient eligibility, blocking, unread sync, and an unavailable card when access to the original changes. Test with a third account that cannot read the thread.

**21. Block a person across the app.** Confirm the existing bilateral controls and thread behavior cover the new version. Implement any missing entry points and Unblock. Check profile, content, search, feed, comments, messages, notifications and direct requests from both accounts. Keep the block rule enforced in earlier slices as those surfaces ship.

**22. Report a Stack, comment or account.** Validate the reason and details, let the reporter submit once, and route delivery to the agreed support inbox and spreadsheet. Keep identities and details available only to authorized reviewers, and keep test reports out of real reviewer destinations. The spec’s report confirmation mentions a 24-hour review and Inbox update while review outcomes are out of scope. Confirm what the product can promise before finalizing the copy. Skip an admin UI for v1.

**23. Delete or restore an account.** Implement typed-handle confirmation, immediate sign-out and hiding, then restoration within 30 days. Verify all relevant readers honor the hidden state, including requests from other sessions, old URLs and previews. Test expiry and one-time purge with test data and a controllable clock. Verify the agreed snapshot, remix and handle rules before enabling any production purge.

**24a. Change notification preferences and receive a digest.** Add per-type switches, email cadence, unsubscribe and event deduplication. Keep transactional account email separate. Use a test delivery destination. Verify no digest is sent for disabled types or empty periods.

**24b. Enable or decline push.** Use the same preferences. Verify consent, failed permission handling, unsupported environments, subscription cleanup and iPhone Home Screen behavior on a real device. Keep Activity available without push.

**25. Export a Stack as an MP4 — replaced Dec 6 by share images (owner).** Do not build the video. The share sheet makes images instead (Task 25b).

**25b. Sharing: share images, share sheet and link page (Dec 6 handoff).** The design is [`project/party-mode/sharing-dec6/README.md`](../project/party-mode/sharing-dec6/README.md) (screenshots, real sample images, design canvas), and the spec is Flow 4. Owner's decisions (Dec 6):
- three PRs;
- "Invite Only" instead of "Unlisted";
- after sign-in, the link page's bucket-list button opens the Stack choosing picks.

PR 1, share images and the Images tab (branch `share-images`):
- S-1. The share sheet shows tabs 📸 Images and 🔗 Link (opens on Images, × closes), with no "In a text". In this PR the Link tab has the URL with Copy and Open page, and the Invite Only note (Add to bio removed after the phone check, owner, Dec 6); its browser preview comes with the link page.
- S-2. Mexico City Bars (7 picks) makes 3 images that match `images/mexico-city-bars-*`. Image 1 ends under Baltra Bar's tags, image 2 ends on the line "07 Salón Cielito Lindo", and image 3 starts with its note and is a short card.
- S-3. Etsy Finds makes 2 images. "For the desk" and "Brass paperweight…" are at the bottom of image 1, and the pick's note continues at the top of image 2.
- S-4. No image ends with a section title as its last line.
- S-5. Every full image has the 612-tall card at top 32, the header band and a blank footer. Only the last has the counts bar and the tagline.
- S-6. Saved files are 1080×1920 PNGs named `{slug}-{n}.png`. Safe-zone shading never appears in them.
- S-10. The Images tab has exactly two buttons, Share… and Save N images, plus Copy caption ("Caption copied").
- S-11. The preview row snaps image by image with "1 / 3" under each, then "N images · 1080×1920" and Show/Hide safe zones (a 58 px strip on the right and the bottom 130 px, "App buttons and caption sit here").
- S-12. Your own Private Stack: Share offers to make it shareable, as before.

**Status: PR 1 built Dec 6 (branch `share-images`, no database change).**
- **How it works.** The images come from one off-screen card laid out at the content width with the design's share-card spacing. Its line boxes and tag rows give the cuts, and the same measured boxes are painted on canvas for the preview and the 1080×1920 export alike. This replaces `StoryPages.ts`.
- **Tests.** `share-images.e2e.mjs` 8/8: S-1 to S-6, S-10, S-11. Its two sample Stacks are the design's, and two of their picks have 4 tags while the app allows 3, so those rows skip the write checks.
- **Compared with the handoff's images.** Mexico City Bars is the same image by image: image 1 ends under Baltra Bar's tags, image 2 at "07 Salón Cielito Lindo", image 3 is a 193 px card.
- **Older tests updated for the new sheet.** The address and its Copy are on the Link tab, and Copy leaves the sheet open as designed: `published` 9/9 and `stack-page` 9/9. Also `back-sheets` 6/6, `feed-actions` 8/8 (S-12, FA-9), `profile-hold` 9/9, `page-scroll` 4/4, `finalize-preview` 12/12, `cards` 21/21, `share-update` 4/4, `profile-menu` 17/17.
- **Close behaviour.** Tapping the dark space beside the images or around the tabs still closes the sheet.
- **Owner's phone check passed (Dec 6).** Add to bio was then removed from the Link tab (S-1 checks it's gone).
- **Review fix (Dec 6).** The author's name is cut with "…" by the browser, but the canvas drew all of its letters, including the hidden ones, over the gap and the username. Text in a box that hides its overflow is now drawn only where it shows, ending with "…" where the browser puts one. New S-13 (a 50-character display name beside a 30-character username, checked in the preview and the saved PNG) failed on the earlier code (name letters in the gap and over the username) and passes now. `share-images` 9/9 twice; `published` 9/9, `stack-page` 9/9.

PR 2, the link page (signed out):
- S-7. The link page shows every pick with its link chips (Dec 10; was its arrow), comments collapsed at the end, then the bucket-list button and "made with stack."
- S-8. Signed out, the bucket-list button asks the visitor to sign in or create a free account ("Sign in or create a free account to save these picks to your bucket list.", owner, Dec 6: the handoff's "Sign in to…" read as existing accounts only), then opens the Stack choosing picks; a new account works the same.
- S-9. Signed in, opening the same link shows the normal Stack page, not the link page.
- S-8b. Back from a Google sign-in started by that button, the Stack page opens choosing picks too.
- S-14. A Stack with no comments says "No comments yet"; a Private or deleted Stack's link keeps today's not-available page.
- S-15. Signed out, the page comes with only the visible comment count; the thread is read when opened (page by page, past the API's row limit), with Try again if that fails. With 1,003 comments: "View 1003 comments", no comment text in the page, and the last comment reachable.

**Status: PR 2 built Dec 6 (branch `share-link-page`, no database change).**
- **What it does.** Signed out, `/{handle}/{slug}` renders `LinkPage`; signed in, `DetailScreen` as before. `/s/{id}` already forwards there. The share card's content is one component (`ShareCard.tsx`), used by the images and the link page. The bucket-list button signs in, then opens `?choose=picks` (email code) or resumes `bucketchoose:{id}` (Google), and either way the Stack opens choosing picks.
- **Tests.** `share-link-page.e2e.mjs` 5/5 (S-7, S-8, S-8b, S-9, S-14).
- **Full set on the branch.** 58 suites; 53 passed. The 5 that failed opened a Stack's link signed out and expected the Stack page:
  - `picks` 7d/7e: the visitor now signs in.
  - `buckets-add` AP-9: signed out, the link page's button then choosing picks replaces Save and press-and-hold, which signed-out visitors no longer see.
  - `back-sheets` BK-1: runs after BK-3, signed in.
  - `stack-page` SP-4 and SP-9: the 320 px and short-screen phones use the signed-in session.
  - `links` 3: the author's link is checked signed in, as 3b, since the link page names the author without a link, as designed.
- **After those test changes:** `picks` 44/44, `buckets-add` 12/12, `back-sheets` 6/6, `stack-page` 9/9, `links` 10/10.
- **Review fix (Dec 6).** The link page came with every comment: a Stack with 1,003 sent 1,000 of them in its HTML (311,559 bytes), and the API's row limit made the row say "View 1000 comments". Signed out, the page and its metadata now read only `comment_count:comments(count)`. Opening the comments reads them with the cards' page-by-page loader (`fetchComments`) and keeps them, with Try again on failure. Signed in, the Stack page still loads its threads with the Stack. The same Stack's page is now 15,676 bytes and says "View 1003 comments".
  - New S-15 (1,003 comments): the count, no comment text in the page, no reads before opening, a failed first read then Try again, and all 1,003 shown with the last reachable. It failed on the earlier code (the row said "View 1000 comments") and passes twice. S-7 now waits for the thread.
  - `share-link-page` 6/6; `links` 10/10, `published` 9/9, `stack-page` 9/9, `feed-actions` 8/8, `picks` 44/44, `buckets-add` 12/12, `share-images` 9/9.
- Owner's phone check passed Dec 8.

PR 3, the Link tab's preview: a browser frame (🔒 and the short URL) showing the link page at about 77%, scrolling. Checks:
- S-16. Signed in, Share › Link shows the browser bar (🔒, the short address) over the link page (the signed-out page, via `?preview=link`) at 77%; it scrolls; Copy and Open page are under it.
- S-17. In the preview the bucket-list button does nothing (no sign-in, no navigation), and the preview adds no history step: closing the sheet, one Back leaves the Stack as before.
- S-18. The preview (?preview=link) comes with only the visible comment count even when the person sharing is signed in; the thread loads when it's opened there (with 1,003 comments: "View 1003 comments", no comment text before opening, comment 1,003 reachable after).

**Status: PR 3 built Dec 6 (branch `share-link-preview`, no database change).** The Link tab frames `/{handle}/{slug}?preview=link`, which renders the link page for anyone (signed in too), with an inert bucket-list button, in a 300 px browser frame at 77% (the page at 390 px). S-17 found that after a tap inside the preview Escape stayed in the frame; the preview now hands Escape to the sheet. `share-link-page` 8/8 (S-16, S-17 new), `share-images` 9/9, `published` 9/9, `stack-page` 9/9, `back-sheets` 6/6. **Review fix (Dec 6):** signed in, `?preview=link` still loaded every comment thread with the page, so with 1,003 comments it sent 1,000 and said "View 1000 comments". It now asks for only the count, signed in or not, and the thread loads when opened there. New S-18 (the 1,003-comment Stack, previewed signed in: "View 1003 comments", no comment text in the page, no reads before opening, comment 1,003 reachable after) failed on the earlier code and passes twice; `share-link-page` 9/9. Owner's phone check passed Dec 8.

**Full set on main (Dec 7, at 877ee55, all three sharing PRs #121, #122/#123 and #124):** 57 suites, all passed.

Link page links (owner, Dec 7, the question left from PR 2): the author's name links to their profile, and the "made with stack." mark to Stack's feed. Checks:
- S-19. Signed out, the link page's author (avatar, name and @handle) is a link to `/{username}`, which opens their profile.
- S-20. "made with stack." is a link to the feed (`/`), which opens it signed out.
- S-21. In the share sheet's Link tab preview neither is a link (the preview stays put, as the bucket-list button does), and the share images are unchanged (no underline or link styling; S-1 to S-6 still pass).
- S-22. Owner's phone check on the preview.

**Status: built Dec 7 (branch `link-page-links`, no database change).** The link page's author row is a link to their profile (`CardIntro`'s `authorHref`, only on the link page, so the share images are unchanged), and "made with stack." a link to the feed; both look as before. In the share sheet's preview neither is a link. `share-link-page.e2e.mjs` 12/12 (S-19 and S-20 failed on the earlier code; S-21 guards the preview); `share-images` 9/9, `links` 10/10. **Owner's phone check (S-22) passed; merged Dec 8 (#126).**

Signed out, activity only after signing in (owner, Dec 8): "no comments if you are signed out… a non-signed in user just can't access more data until they sign up or sign in." Checks:
- S-23. Signed out, the link page shows no comments and reads none (no comment text in the page, no comment requests). The bottom of the card is an activity row like the feed card's: 💬 comments, ♡ likes, 🔖 saves, ↻ reposts, each with its count.
- S-24. Tapping 💬 opens the sign-in sheet ("Sign in or create a free account to see the comments."), with Create account offered. Signed in that way, the Stack page opens with its comments.
- S-25. Tapping ♡, 🔖 or ↻ opens the sign-in sheet too ("Sign in or create a free account to like, save and repost Stacks."); nothing is liked, saved or reposted. Signed in, the normal Stack page shows.
- S-26. In the share sheet's Link tab preview the row shows the same counts and does nothing when tapped (no sign-in, the preview stays put).
- S-27. Owner's phone check on the preview.
- S-28 (Dec 10). Signed out, the link page has a clear "‹ Back" pill above the card (44 px tall, ink border and shadow). Opened from the feed it goes back to the feed; opened directly (from another app) it goes to the feed. S-28b: the share sheet's Link tab preview has no Back. Phone check: signed out, tap a card on the feed, then Back.

**Status: built Dec 8 (branch `link-page-gate`, no database change).** Signed out, the link page's comments are gone (it never reads them); the card ends with the feed card's activity row, 💬 ♡ 🔖 ↻ with their counts, and each part opens the sign-in sheet (💬: "…to see the comments.", then the Stack page with its comments open; ♡ 🔖 ↻: "…to like, save and repost Stacks.", then the Stack page as it is). In the share sheet's preview the row does nothing. S-23 to S-26 replace S-15 and S-18 (the comments no longer open on the link page); S-7 and S-14 now read the row. All six failed on the earlier code and pass now. S-7 also checks the bucket-list button keeps its styling (caught on the way: removing the comment styles had taken its rules too). `share-link-page.e2e.mjs` 14/14; `links` 10/10, `published` 9/9, `picks` 44/44, `buckets-add` 12/12, `share-images` 9/9, `stack-page` 9/9. **Owner's phone check (S-27) passed; merged Dec 8 (#128).**


## Phase 6 · Release checks

**26. Verify the complete product in preview.** Run the worked example from draft through post-publication edit; exercise the flows with owner, visitor, third account and blocked account roles. Verify legacy content and links using test fixtures, clean setup and upgrade migrations, authentication provider configuration and failure handling. Apply the supplied favicon, touch icon and manifest assets if they are not already wired up. Review tablet and desktop layouts against the supplied references. On a real iPhone, verify scrolling, safe areas, keyboard behavior and Reduce Motion. The latest Nov 29 navigation decision keeps the app bar fixed and full size (PR #68); do not reintroduce the earlier hide/shrink behavior. Exercise keyboard and VoiceOver paths and the spec’s WCAG 2.2 AA checks. Log results with actual environment and evidence. Fix failures in the flow where they belong.

## Decisions to bring up when needed

- **Before account or URL rollout:** confirm whether live accounts, password-only sign-ins, older drafts and shared URLs exist. The audit determines compatibility work before retiring old routes or login behavior.
- **Before link metadata (G-2):** confirm the label rule. A custom label or the domain makes the flow testable without remote fetching. If title fetching is approved, add it as its own task and secure the outbound fetch against access to internal destinations, redirects and excessive response sizes.
- **Before public image generation and signed-out Home:** confirm server-rendered emoji (G-4) and the signed-out homepage decision (G-14). The icon pack is already supplied.
- **Before release:** close any unresolved issues called out in Tasks 17 and 22, confirm production migration and recovery steps, and review optional third-party services against their actual requirements.

## Prompt to start the next task

> Do Task [number] only from the Stack Party Mode v1 build plan. Read the corresponding part of the functional spec. Before editing, tell me the user outcome and the code or migrations you expect to reuse or touch. Implement the smallest complete version, including permission checks and failure handling where needed. Demonstrate the acceptance checks through the real app and exercise the relevant API or data boundary when access matters. Report the diff, checks that passed, and any blockers. Stop after this task.
