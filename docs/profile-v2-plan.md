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
2. Replace Featured with up to three ordered Public Stack pins. An eligible existing featured Stack becomes pin 1. Unpinned Stacks sort by first publication, and edits never move them. Profile pins are separate from saved picks in buckets.
3. Retire Manage stacks and its menu links only after equivalent actions and draft return routes work on the profile/Stack page.
4. The owner has Stacks, Buckets, Saved, Reposts, Drafts and Connect. Visitors have Public Stacks, Public Buckets when present and Connect when links exist. Visitor queries, counts and metadata must exclude private data.
5. Preserve the existing app navigation outside Select. **In Select mode, replace it with Delete**, then restore it on exit (user answer during integration).
6. **Select all with a search selects every match**, including matches below the fold. With no query it selects the current visibility list. Never include another visibility list or unseen nonmatching records (user answer during integration).
7. Use **Invite Only** for stored `unlisted` on screen, with the clear anyone-with-the-link explanation. Public/Private/Invite Only remain the existing three modes. No invitations or new access mode.
8. Bulk deletes are all-or-nothing. Pin order is server-persisted; list/grid preference is local to the device and tab. Drafts keep their existing private storage and edit-target/base-version semantics.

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

No bucket data model/read path, Ask model, report flow, notification-preference/digest flow, remix-permission switch or Help/Terms routes were found. Do not claim these are working merely because the export says "unchanged". Use the broader plan's Tasks 14–17, 22 and 24 for their requirements. Split a missing foundation into a named, reviewable dependency before enabling its profile surface. Keep user outcomes complete and don't add dead menu rows. Active coding starts with a fresh trace because create-flow work may land first.

## Delivery sequence and acceptance

Source P-n IDs are retained for handoff traceability. The order below repairs missing dependencies in the export. P11's documentation integration is completed by this handoff; verification remains part of every slice. Each task starts with its named user outcome, scope and acceptance checks before editing code.

### P13 — Asks retired

**Outcome:** no user can create or answer an Ask or receive an ask notification. Recheck all callers, routes, notification types/preferences and server entry points. At the inspected main this is principally a requirements cleanup because no implementation was found. Record that verified no-op instead of adding code. If later main has implemented Asks, remove reachable paths and disable writes with a reviewed compatibility/data-preservation plan. Historical migrations and archived design exports remain history.

**Checks:** source Q1 and `07` D; a targeted search distinguishes the feature from ordinary English "ask" and schema tasks. Create/Remix/draft entry points and non-ask Activity remain functional. This slice can close with no application diff when the fresh trace confirms absence.

### P1a — Owner header, menu and existing destinations

**Outcome:** owner opens ⋯ for Edit profile, Share profile, Account, Blocked accounts and logout. Match screenshot 24, grouping, shadows and red logout. Reuse real sheets/routes and the existing auth/session handling. Remove old header buttons when their replacements work. Preserve profile/handle/link editing and share image behavior.

**Checks:** AC-1.1–1.2 for the completed destinations; Back/Escape/backdrop, keyboard focus return, successful and failed logout/save, current follow-count preference. No private Stack count may leak into shared profile images or visitor metadata.

### P1b — Complete settings dependencies

**Outcome:** every menu row shown in screenshot 24 reaches a working destination and reflects persisted settings. Deliver separate outcomes as needed for Notifications with a real summary, the remix-permission switch with server enforcement, Help/Terms and report dependencies for P9. Reuse implementations if they have since landed. The export's weekly-email sample is not a default value to hard-code.

**Checks:** AC-1.2–1.3 and existing functional-spec settings/remix/report contracts. Test another account cannot change preferences and disabled remix is enforced through the real server path. Mark broader product dependencies explicitly if unavailable; do not silently hide required rows and call the full menu delivered. Sending emails, enabling push and preparing legal content follow their own existing product decisions.

### P2 + P3 — Tabs and Connect

**Outcome:** six owner tabs, reachable by arrows/scroll, with Connect showing actual profile links and Edit links. Deliver the tab shell and Connect together so no new tab is a dead end. Existing Stacks/Saved/Reposts/Drafts keep working while their tiles change later. Buckets is delivered with its foundation in P4b rather than populated with fixtures.

**Checks:** AC-2.1–2.3 and AC-3.1–3.2 for implemented data sources; no Drafts count, tapped tab visible, overflow arrows at both edges, Reduce Motion, tab switch ends modes/closes menus/clears query. Use validated existing URLs and safe external-link behavior. Connect disappears for visitors with no links.

### P4a — Profile tiles and list rows for existing data

**Outcome:** Stacks, Saved, Reposts and draft previews use the same two-up visual language; 3–4 columns on wider screens. Match screenshots 01, 04, 14, 21 and 22. Reuse/extend GridCard when it fits; introduce only the profile variants actually used. Keep feed-card layout scoped separately. Repost tiles omit the note in this surface without deleting stored repost notes or changing Following.

**Checks:** AC-4.1–4.2 for existing records, untitled/city-only drafts, legacy lines and safe link/tag text. Three preview lines, bounded/wrapping titles, badges and stable routes. Check 320/390/430 and desktop, loading, genuine empty states and failed reads without falsely showing empty data.

### P4b — Real bucket tiles

**Outcome:** Buckets shows real accessible buckets with progress and opens their real pages. This depends on the broader plan's bucket storage/access/page outcome (Tasks 15–17). If it remains unbuilt, implement that prerequisite as separately named user outcomes before completing P4b/P9. Tiles are the agreed temporary design, not temporary data.

**Checks:** AC-4.2 and visitor bucket checks; owner sees own buckets, visitor sees only Public buckets and no private count, title or progress. Reuse the bucket domain's actual checked/total calculation and preserve snapshot/source-access rules.

### P5a — Three Public pins and correct profile order

**Outcome:** owner pins up to three eligible Stacks; all profile views show those first in their saved order, then first-published date descending. Migrate the existing owned, published, Public featured Stack to pin 1. Clear its caption from the UI. Keep historical fields until replacement readers/writers are traced.

**Required integrity:** derive owner from session; validate Stack ownership/Public status and uniqueness on the server. Enforce maximum three atomically under concurrent pins (serialize per owner or equivalent). Automatically remove a pin atomically on deletion or every Public→non-Public write path, including edit publishing and older callable APIs. Reject unauthorized pin/reorder writes. New pins append. Restrict legacy featured/manual-order writers so stale clients cannot restore a fourth or non-Public pin or alter the new ordering.

**Checks:** AC-5.1, AC-6.2/6.2b; concurrent fourth pins, duplicate/retried requests, cross-owner IDs, featured backfill with null/deleted/private data, visibility change through Stack sheet and editor, Public return does not repin, edit leaves published dates intact. Profile-only sorting must not change For you, Following/repost or Explore ordering. Migration/rollback and database-before-app order are documented when required.

### P5b — Stacks dropdown and layout preference

**Outcome:** Public by default; Private & Invite Only switches only the owner's list. Dropdown supplies list/grid and, when P7 is ready, Select. Preserve functioning management actions until P10 closes their replacement path.

**Checks:** AC-5.2–5.3 and AC-10.4. Counts match the visibility list, no visibility mutation on layout/filter change, preference per device and tab (scope stored preference to signed-in account to avoid accidental cross-account carryover). Apply the current Invite Only name and link-access explanation. Public pin controls never appear on Private/Invite Only tiles.

### P6 — Tile actions and pinned-only Move

**Outcome:** long-press/right-click/keyboard ⋯ opens Move, Pin to top/Unpin, Share and confirmed Delete; only pins can move. Pair the menu with the P5a writes. Ship accessible reorder in the same slice, reusing create-flow gesture lessons without importing editor state/history into profile code.

**Checks:** AC-6.1–6.5 and AC-11.1–11.2. Hold 450ms, >8px scroll cancellation, release never opens tile; Menu/Shift+F10, focus return and Space/Enter; cancellation, pointer/touch cancellation, unmount and queued-frame cleanup; max-three message. Save pin order on Done, restore persisted order on failure, and preserve stable IDs. Private Share uses existing privacy sheet. Single delete is confirmed and owner-authorized, keeps other users' pick snapshots and does not resurrect after stale saves.

### P8 — Draft cards and deliberate Build entry

**Outcome:** Drafts dropdown/list-grid, newest edited first, ordinary Draft badge for new and edit drafts; tap/Edit opens the correct editor at Build. Existing live content is untouched. Expand owner-only summary data for previews only as needed.

**Checks:** AC-8.1–8.3/8.5. ID and content/base-version retained, both old and new drafts, city-only/over-limit content, direct route access denied to second account, edit draft deletion leaves live Stack. Profile entry opens Build, refresh still restores the saved create-flow step. Exit/Back returns to Profile Drafts with the agreed toast; preserve PR #83's final history fix and publish/status protections. Draft Select/delete arrives with P7.

### P7 — Select and atomic bulk delete

**Outcome:** select Stacks/drafts in the current list, confirm Delete N and remove all or none. Delete replaces nav only during Select and restores it on cancellation, tab change or completion. Capture stable IDs and the expected resource kind for the confirmation; never expand deletion from a stale search at submit time.

**Required integrity:** one server transaction validates every requested ID and ownership before deleting. Mixed-owner, wrong-kind, duplicate, empty, invalid, stale/deleted IDs and permission/constraint failures must have defined, tested behavior without partial success. Use the existing per-Stack delete effects. Delete edit-draft rows only, preserving live targets. Retried requests and lost responses must reconcile without deleting a new/different set. Enforce request size bounds needed for the actual selection flow; never silently truncate Select all to a loaded page.

**Checks:** AC-7.1–7.5/8.4 plus direct authenticated/signed-out/second-account calls, partial failure and lost-response retry. Selection is retained on failure. With a query, all matches including below the fold are selected; no nonmatching records. Changing visibility list or tab ends Select. When a selected Stack becomes inaccessible or changes visibility, revalidate at submit and refresh selection safely.

### P12 — Search, Saved unsave and selection integration

**Outcome:** search appears when the unfiltered current Stacks/Saved list has >6 items, matching title and pick text. Clear or switch tabs resets query. Saved bookmark unsaves without opening the Stack. Local layout preferences are covered in P5b/P8.

**Checks:** AC-10.1–10.4, seven→six after unsaving, zero matches, hidden visitor search, query retained while filtering yields fewer than seven, unsave failure restores tile, stable account-scoped preference. Test search with pagination/limits so a match outside the loaded subset is not silently omitted. Integrate the confirmed Select-all search scope with P7; use actual result IDs, not all owner IDs.

### P9 — Visitor profile

**Outcome:** signed-out and other signed-in viewers see Public pinned-first Stacks, eligible Buckets and Connect, plus Follow and ⋯ Share/Block/Report. Depends on P1–P4, P5a and required Report/Bucket foundations. No owner actions, Reposts tab, Saved or Drafts.

**Checks:** AC-9.1–9.2 and AC-3.2 with owner, signed-out, second and blocked roles. Exercise canonical/legacy profile routes and share images, data readers, counts and metadata. Private titles, pin IDs, draft previews and totals stay private. Follow/sign-in resume, report validation and bilateral Block keep existing behavior.

### P10 — Retire Manage stacks and superseded paths

**Outcome:** every create/edit/profile/settings flow lands at a working destination with no link to obsolete management. Depends on P5–P9 replacement actions and P7 atomic deletion. Remove ManageScreen and links, the old reorder/feature UI and unused callers; retire legacy writer capability without deleting required historical sort data. Existing `/settings/stacks` bookmarks receive a deliberate safe redirect to the relevant owner-profile list, including drafts, rather than a dead page.

**Checks:** search reachable code for `/settings/stacks`, `SHOW_DRAFTS`, old featured/reorder settings and editor fallbacks; validate Back after open-from-Stack and open-from-Drafts, full-page reload and stale links. New publish Done respects pins-first ordering: a new Stack goes immediately after pins, while an edited Stack stays in place. Update create-flow tests only where the new profile requirements intentionally supersede an assertion.

### P11 — Reconciliation and final checks

**Outcome:** docs, implementation and tests describe the same profile; source screenshots remain traceable. P11's import/spec/plan work is prepared here, while each application slice and all device checks are pending.

**Checks:** cross-reference each source P1–P13 and AC to the slice above. Run the final relevant browser/DB checks on production's PostgREST version; keep test-target guards. Record actual iOS Safari and Android Chrome, safe areas, hold versus scroll, keyboard/screen reader, Reduce Motion and bulk-delete error recovery separately. Leave real-device results pending until performed. Do not label unavailable device checks passed.

## Test and release discipline

Use the agreed speed workflow: run the regression and affected suites after a small fix, reuse one healthy environment/build per code version, and run the broader relevant set once on the final version. Start with two independent browser workers when useful. Serialize migrations, rollback and shared fixtures. Before/after proof is focused on non-obvious regressions rather than rebuilding every old version. Preserve owner-access, atomicity, late-response, conflict and duplicate-prevention coverage. Do not rerun create-flow suites for this documentation-only import.

Any pin/bulk-delete/settings migration gets local upgrade and rollback verification, exact release order, read-only production verification and a separately authorized rollout. This handoff does not apply migrations, mutate live profiles or start implementation.

## Prompt when ready to start

> Finish the current create-flow work before starting Profile v2. When I explicitly name a profile slice, read `docs/profile-v2-plan.md`, `project/party-mode/profile-v2/INTEGRATION.md`, the relevant source rules/screenshots and current repo spec. Refresh the code trace first. State the one user-visible outcome and acceptance checks, then implement only that slice with its matching visuals. Reuse existing validation, data access, auth, sharing and navigation where they fit. Include required server permissions, atomicity and failure recovery. Add no speculative abstraction, dependency or migration. Use focused tests after changes and one broader relevant pass on the final version. Report reuse, additions, verified checks and remaining gaps. Stop when that slice's checks pass.
