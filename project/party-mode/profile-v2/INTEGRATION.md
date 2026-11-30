# Profile v2 repository integration

Prepared Nov 30, 2026 from `stack-profile-v2-handoff-v2.zip`. All 49 supplied files are preserved byte for byte, including 38 screenshots, two design HTML files and the reference-only living spec. This file is a repository overlay, not part of the original export.

## Start and precedence

Read [the queued implementation plan](../../../docs/profile-v2-plan.md) before implementing. Profile v2 is queued behind completion of the current create-flow work, including the browser-Back follow-up in PR #83. Importing this package changes documentation only. Start coding only when the user names a Profile v2 slice.

The latest user decisions and repository reconciliation below override conflicting export labels or screenshots. The supplied `05-DECISIONS.md` records approved product decisions, including complete retirement of Asks. Do not reopen those choices merely because the old app differs. The living spec in `reference/` is reference material and must never replace `docs/stack-spec.md` wholesale.

## Reconciliation with the current repository

- The export's baseline is `da41a88`. Integration was traced at `c5b7ca2` (main, PR #82). Recheck main and the create-flow Back fix before implementation. Preserve the final create/edit recovery, immutable links, conflict and attempt-history protections.
- **Select replaces navigation.** Confirmed by the user during integration. The red Delete bar temporarily replaces the app navigation while selecting Stacks or drafts. Cancelling, changing tabs or finishing restores the existing navigation. Outside Select, retain the current fixed, full-size navigation and its badge behavior. Prototype navigation dimensions and icons are reference only.
- **Search plus Select all.** Confirmed by the user during integration. With an active search, Select all selects matching results only, including matches below the fold. Without a query, it selects the current visibility list. Capture the selected IDs for confirmation and delete only that confirmed set.
- **Invite Only wording.** PR #82 established Invite Only as the on-screen name for stored `unlisted`; PR #83 clarifies that anyone with the link can view. Use `Private & Invite Only` in combined menus, Invite Only tile labels and explanatory copy that says anyone with the link can view. The export's Unlisted wording remains untouched as historical source. This adds no invitation system or sign-in restriction.
- **Visitor search.** `02` section 1.9a explicitly hides search for visitors. Screenshot 26 accidentally shows the owner's search box. Follow the rule and omit it from visitor profiles.
- **Draft entry versus recovery.** A deliberate tap from Profile v2 Drafts opens Build, including edit drafts. Browser refresh and direct draft links retain the create flow's saved-step recovery. Scope the override to the profile entry point; preserve draft ID, content and base version.
- **Edit return.** Asks, Manage stacks and Featured are being retired. Replace every reachable Manage stacks entry and editor fallback before removing the screen. Opening an edit from the Stack page returns there on unchanged exit. Opening an edit draft from Profile Drafts returns to Drafts on exit. Successful Publish continues to use the current Published screen.
- **Profile sorting only.** Unpinned profile Stacks use first-published date, with a deterministic ID tie-breaker. Do not change Home/Following/Explore chronology or wipe historical `feed_at`, `shared_at` or `profile_position` values to achieve this.
- **Asks are not implemented in the inspected app.** No Ask model, AskCard, asks table or ask-notification type was found in `web/src` or the migration set. The spec and original plan still prescribe them. Retire those requirements now and verify again before the removal slice. Do not create a schema migration merely to remove a hypothetical table.
- **Buckets are removed for now (decided Nov 30).** Ignore the export's Buckets tab, tiles, screenshots and checks; see decision 9 in the plan.
- **Missing product foundations.** Notification preferences/digests, the remix toggle, Help/Terms screens and reporting are described in the export as existing but lack implementations in the inspected repository. The plan names the prerequisites. Never use sample data, fake weekly-email summaries or success toasts as their production implementation.

## Screens and design use

Match each slice to `03-VISUAL-SPEC.md` and its numbered screenshots as it lands. The profile HTML is a Claude Design source, not a page to paste into Next.js. The bundled create-flow HTML is a link destination illustration; the current repository's create-flow plan and code govern that flow. Inspect source rules alongside visuals, especially for permission-sensitive visitor states.

## Delivery controls

Use the [profile checklist](../../../docs/profile-v2-checklist.md) as the delivery ledger. Every implementation slice remains pending. Record emulated-browser results and real iOS/Android results separately. Reuse the focused-testing workflow from the create-flow work.
