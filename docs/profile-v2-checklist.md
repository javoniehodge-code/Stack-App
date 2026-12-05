# Profile v2 delivery checklist

**Built Dec 1–3 (P1–P10, P12, P13); P11 reconciled Dec 3.** The [plan](profile-v2-plan.md) defines scope, order, dependencies and security checks. [Source acceptance checks](../project/party-mode/profile-v2/04-ACCEPTANCE-CHECKS.md) retain their original AC IDs. Check a slice only after implementation and relevant verification. Record real-device validation separately.

- [x] Versioned handoff imported, source assets preserved, code traced, target spec/flow docs reconciled, task dependencies and starter prompt prepared.
- [x] User decisions recorded: Select replaces bottom nav; Select all with a query selects matches only, including below the fold.
- [x] P13 Asks retirement verified Dec 1 against `e7d8a5e` and production (read-only): nothing reachable; docs already record the removal. No code change.
- [x] P1c Header theme and the counts switch (requested Dec 1): built; no migration. `profile-tabs.e2e.mjs` 32/32, `profile-menu.e2e.mjs` 17/17. Real-phone checks pending.
- [x] P1a Owner header/menu and existing destinations: the ⋯ menu with Edit profile, Share profile, Account and sign-in, Blocked accounts and Log out; the share card's Public count. `profile-menu.e2e.mjs` 12/12 (with P1a-4b, Tab kept inside the menu); full set passed before that fix. Connect ▾ stays until P2/P3; Notifications, remix, Help and Terms are P1b.
- [x] P1b Settings: the remix switch (migration `20261208000000_allow_remix`, applied to production Dec 1; PR #87 deployed). Notifications, Help center and Terms stay out of the menu until they have real destinations (decided Dec 1).
- [x] P2/P3 Tabs and Connect with real data (built Dec 1; Buckets was a "coming soon" tab, owner only, until the bucket tiles of Phase 4 PR 2, Dec 4). `profile-tabs.e2e.mjs` 11/11, `profile-menu.e2e.mjs` 17/17. Real-phone checks pending.
- [x] P3b Edit links redesign (handoff Dec 1): migration `20261209000000_profile_links` applied to production Dec 1; PR #90 merged. `profile-tabs.e2e.mjs` 26/26, `edit-links-strict.e2e.mjs` (next dev) 1/1. Real-phone checks pending (phone checklist §8 step 8).
- [x] P4a Tiles for Stacks, Saved, Reposts and Drafts (Dec 1; list rows come with P5b). Phone check passed; affected suites passed (see the plan).
- P4b removed: buckets are removed for now (decided Nov 30), so there is nothing to build.
- [x] P5a Three Public pins, legacy-feature migration, atomic eligibility and profile-only ordering: migration `20261210000000_profile_pins` applied to production Dec 2; PR #95 (`d6aece1`). `profile-pins.e2e.mjs`, pin SQL tests and races. Phone check passed.
- [x] P5b Stacks dropdown, visibility lists and per-device layout: PR #93 (`16e9eef`), with P12's search and Saved unsave. Phone check passed.
- [x] P6 Hold/right-click/keyboard menu and pinned-only Move: PR #96 (`348b165`). `profile-hold.e2e.mjs` 9/9. Phone check passed.
- [x] P8 Draft tiles, profile-to-Build entry and correct editor return: PR #98 (`0891063`). `profile-drafts.e2e.mjs` 7/7. Phone check passed.
- [x] P7 Atomic Select/delete for Stacks and drafts, navigation replacement and confirmed search scope: migrations `20261211000000_bulk_delete` and `20261212000000_bulk_delete_owner_locks` applied to production Dec 2; PR #97 (`b030675`). `profile-select.e2e.mjs` 7/7, bulk delete SQL tests and 8 races. Phone check passed.
- [x] P12 Search, unsave and selection integration: search and Saved unsave in PR #93, Select all on search matches in PR #97. `profile-tabs.e2e.mjs` (S-1, S-2), `profile-select.e2e.mjs` (SEL-3).
- [x] P9 Visitor profile, access roles, Follow/Share/Block, as the owner's Dec 3 view: PR #100 (`ba75263`). `profile-visitor.e2e.mjs` 9/9. Phone check passed; live check Dec 3 (signed out). **Report is not built**: it is its own step (decided Dec 3), so the visitor ⋯ has Share profile and Block only.
- [x] Back closes Share and sign-in sheets (found in the P9 phone and live checks): PR #101 (`8bd8102`). `back-sheets.e2e.mjs`. Phone check passed.
- [x] Colours (Dec 3): cream page background everywhere, lighter cream inside Stacks; PR #99 (`b11dc0c`).
- [x] P10 Manage stacks retired after replacements; old bookmarks/fallbacks handled: PR #102 (`a39603d`). `profile-retire.e2e.mjs` 4/4. Phone check passed.
- [x] P11 Final docs/test reconciliation against completed code (Dec 3): the spec's Flow 8, Back rule and coverage table, the user-flow pages and this checklist follow the built profile; each source task and AC traced to its slice and checks below.
- [ ] Real iOS Safari validation recorded with device/browser/version. (The owner's phone checks passed for every slice, but device model, OS and browser versions weren't recorded, and safe areas, hold versus scroll, VoiceOver, Reduce Motion and bulk-delete error recovery weren't each checked separately. Pending.)
- [ ] Real Android Chrome validation recorded with device/browser/version. (Not performed. Pending.)
- [ ] Report (profiles and Stacks): its own step; the visitor ⋯ and Stack ⋯ gain Report then.
- [ ] Bottom navigation in the Dec 3 visitor design's new look: a later change (decided Dec 3).

## Source traceability (P11, Dec 3)

Each source acceptance check ([04](../project/party-mode/profile-v2/04-ACCEPTANCE-CHECKS.md)) and task ([06](../project/party-mode/profile-v2/06-TASKS.md)) against the slice that built it and the browser or database checks that cover it. Agreed deviations from the source are noted.

| Source | Slice (PR) | Checks | Deviation |
| --- | --- | --- | --- |
| AC-1.1 header | P1a | `profile-menu` P1a-1 | — |
| AC-1.2 ⋯ menu | P1a, P1b | `profile-menu` P1a-2 | Notifications, Help center and Terms wait for real destinations (Dec 1); the counts switch was added (P1c) |
| AC-1.3 remix switch | P1b (#87) | `profile-menu` P1b-*; `allow_remix` SQL | — |
| AC-1.4 navigation unchanged | P2 | `profile-tabs`; Select replaces it only while selecting (`profile-select` SEL-1, SEL-4) | Select's Delete bar (integration decision) |
| AC-2.1–2.3 tab bar | P2 | `profile-tabs` P2-* | Buckets was an owner-only "coming soon" tab (Dec 1); now the bucket tiles, and a visitor tab with Public buckets (Phase 4 PR 2, Dec 4) |
| AC-3.1 Connect | P2/P3, P3b (#90) | `profile-tabs`, `edit-links-strict`; visitor `profile-visitor` VP-5 | — |
| AC-3.2 no links | P3, P9 (#100) | `profile-tabs`; `profile-visitor` VP-5 | Visitors see No links yet instead of losing the tab (Dec 3) |
| AC-4.1–4.2 tiles | P4a | `profile-tabs` T-*; `cards` | Buckets tiles: buckets removed for now (Nov 30) |
| AC-5.1 pins and order | P5a (#95), P10 (#102) | `profile-pins` PIN-*; pin SQL tests and races; `profile-retire` MS-4 | — |
| AC-5.2–5.3 Stacks ▾, list/grid | P5b (#93) | `profile-tabs` M-1–M-4 | — |
| AC-6.1–6.5 hold sheet | P6 (#96) | `profile-hold` H-1–H-8; `back-sheets` BK-5 | — |
| AC-6.2b no Pin on Private/Invite Only | P5a, P6 | `profile-pins`; `profile-hold` H-2 | — |
| AC-7.1–7.5 Select and delete | P7 (#97) | `profile-select` SEL-1–SEL-8; `bulk_delete` SQL and races | — |
| AC-8.1–8.3, 8.5 Drafts | P8 (#98) | `profile-drafts` DR-1–DR-7; `drafts` | — |
| AC-8.4 Select drafts | P7 (#97) | `profile-select` SEL-2, SEL-8 | — |
| AC-9.1 visitor view | P9 (#100) | `profile-visitor` VP-1, VP-2, VP-6, VP-7 | The owner's Dec 3 view: Stacks and Connect only, Follow pill beside the name |
| AC-9.2 visitor ⋯ | P9 (#100), #101 | `profile-visitor` VP-4, VP-8, VP-9; `back-sheets` BK-2 | Report is not built yet (its own step) |
| AC-10.1–10.2 search | P5b/P12 (#93) | `profile-tabs` S-1, S-2 | — |
| AC-10.3 Saved unsave | P12 (#93) | `profile-tabs` S-2 | — |
| AC-10.4 list memory | P5b (#93) | `profile-tabs` M-4 | — |
| AC-11.1–11.2 keyboard | P6 (#96) | `profile-hold` (⋯, Shift+F10, Menu key) | — |
| Task P10 (no AC) | P10 (#102) | `profile-retire` MS-1–MS-3 | — |
| Task P13 asks removed | P13 | Verified Dec 1 (nothing reachable) | — |
| Task P11 docs and tests | P11 | This section; the spec's Flow 8 | — |

## Verification log

| Slice | Commit/environment | Checks and results | Device gaps |
| --- | --- | --- | --- |
| Handoff integration | main `c5b7ca2`; documentation branch | Source hash/count, document links and diff checks recorded in PR | No app code changed; implementation/device checks pending |
| P11 reconciliation (P1–P13 built) | branch `p11-reconcile` at `7605081`; local test environment (PostgREST 14.5, as production) | Full set: 31 browser and guard suites and 13 database checks with both race scripts, all passing (Dec 3) | Real iOS Safari and Android Chrome records still pending (see above) |
