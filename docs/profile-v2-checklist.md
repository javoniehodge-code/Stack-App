# Profile v2 delivery checklist

**Queued after create-flow completion.** The [plan](profile-v2-plan.md) defines scope, order, dependencies and security checks. [Source acceptance checks](../project/party-mode/profile-v2/04-ACCEPTANCE-CHECKS.md) retain their original AC IDs. Check a slice only after implementation and relevant verification. Record real-device validation separately.

- [x] Versioned handoff imported, source assets preserved, code traced, target spec/flow docs reconciled, task dependencies and starter prompt prepared.
- [x] User decisions recorded: Select replaces bottom nav; Select all with a query selects matches only, including below the fold.
- [x] P13 Asks retirement verified Dec 1 against `e7d8a5e` and production (read-only): nothing reachable; docs already record the removal. No code change.
- [x] P1c Header theme and the counts switch (requested Dec 1): built; no migration. `profile-tabs.e2e.mjs` 32/32, `profile-menu.e2e.mjs` 17/17. Real-phone checks pending.
- [x] P1a Owner header/menu and existing destinations: the ⋯ menu with Edit profile, Share profile, Account and sign-in, Blocked accounts and Log out; the share card's Public count. `profile-menu.e2e.mjs` 12/12 (with P1a-4b, Tab kept inside the menu); full set passed before that fix. Connect ▾ stays until P2/P3; Notifications, remix, Help and Terms are P1b.
- [x] P1b Settings: the remix switch (migration `20261208000000_allow_remix`, applied to production Dec 1; PR #87 deployed). Notifications, Help center and Terms stay out of the menu until they have real destinations (decided Dec 1).
- [x] P2/P3 Tabs and Connect with real data (built Dec 1; Buckets is a "coming soon" tab, owner only). `profile-tabs.e2e.mjs` 11/11, `profile-menu.e2e.mjs` 17/17. Real-phone checks pending.
- [x] P3b Edit links redesign (handoff Dec 1): migration `20261209000000_profile_links` applied to production Dec 1; PR #90 merged. `profile-tabs.e2e.mjs` 26/26, `edit-links-strict.e2e.mjs` (next dev) 1/1. Real-phone checks pending (phone checklist §8 step 8).
- [x] P4a Tiles for Stacks, Saved, Reposts and Drafts (Dec 1; list rows come with P5b). Phone check passed; affected suites passed (see the plan).
- P4b removed: buckets are removed for now (decided Nov 30), so there is nothing to build.
- [ ] P5a Three Public pins, legacy-feature migration, atomic eligibility and profile-only ordering.
- [ ] P5b Stacks dropdown, visibility lists and per-device layout.
- [ ] P6 Hold/right-click/keyboard menu and pinned-only Move.
- [ ] P8 Draft tiles, profile-to-Build entry and correct editor return.
- [ ] P7 Atomic Select/delete for Stacks and drafts, navigation replacement and confirmed search scope.
- [ ] P12 Search, unsave and selection integration.
- [ ] P9 Visitor profile, access roles, Follow/Share/Block/Report.
- [ ] P10 Manage stacks retired after replacements; old bookmarks/fallbacks handled.
- [ ] P11 Final docs/test reconciliation against completed code.
- [ ] Real iOS Safari validation recorded with device/browser/version.
- [ ] Real Android Chrome validation recorded with device/browser/version.

## Verification log

| Slice | Commit/environment | Checks and results | Device gaps |
| --- | --- | --- | --- |
| Handoff integration | main `c5b7ca2`; documentation branch | Source hash/count, document links and diff checks recorded in PR | No app code changed; implementation/device checks pending |
