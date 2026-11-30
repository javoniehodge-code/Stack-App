# 06 · Implementation tasks

Each task is small and ends with something a person can see on a phone, in a workable order. Today's code is mostly in `web/src/app/profile/` (`ProfileScreen.tsx`, `ProfileHead.tsx`, `MyStacks.tsx`, `EditProfileSheet.tsx`, `Profile.module.css`) and `web/src/app/settings/`. Checks are in `04-ACCEPTANCE-CHECKS.md`.

| Task | Scope | Visible outcome | Checks | Depends on |
| --- | --- | --- | --- | --- |
| **P1 · Header + ⋯ menu** | Remove the Asking card, Edit profile and Connect buttons, and the share icon. Add the ⋯ circle and the profile menu sheet (rows link to existing screens). Red Log out with spacing; new switch style. | The profile header is clean, and everything is one tap away in ⋯ | AC-1.1–1.3 | – |
| **P2 · Tab bar** | New tab set and order; Drafts without a count; edge fades + ‹ › arrows; tapped tab slides into view. | All six tabs are reachable, and it's obvious the bar scrolls | AC-2.1–2.3 | – |
| **P3 · Connect tab** | Move the Connect menu content into a tab; owner's Edit links button. | Links live on their own tab | AC-3.1, 3.2 | – |
| **P4 · Shared tile** | One tile component (band, badges, title, 3 lines, footer, optional progress) used by Stacks, Drafts, Buckets, Saved and Reposts; list-row variant. | Every tab uses the same card grid | AC-4.1, 4.2 | – |
| **P5 · Pins + ordering + Stacks ▾** | Server: up to 3 ordered pins per profile (migrate featured → pin 1). Order: pins (Public only; auto-unpin on visibility change), then by date first published. Menu: Public / Private & unlisted / list-grid / Select. Remove Reorder, Manage stacks and Feature sheet entries. | Pinned Stacks lead; the rest are newest first | AC-5.1–5.3, 6.2b | – |
| **P6 · Press-and-hold sheet** | 450 ms hold (+ right-click, + keyboard ⋯ on focus, Menu key / Shift+F10, per Q13), Move (drag pinned), Pin/Unpin, Share, Delete with confirm. | Hold a Stack to act on it | AC-6.1–6.5, 11.1–11.2 | P4, P5 |
| **P7 · Select + bulk delete** | Select mode for Stacks and Drafts, Select all, red Delete bar, confirm, batch delete endpoint (all or nothing). | Delete several Stacks or drafts at once | AC-7.1–7.5, 8.4 | P4 |
| **P8 · Drafts tab** | Draft tiles, sort by last edited, tap → editor at Build, hold (Edit/Delete), Drafts ▾. Edit drafts of live Stacks show here as ordinary drafts. | Drafts look like Stacks and open straight into editing | AC-8.1–8.3, 8.5 | P4 |
| **P9 · Visitor profile** | Tabs Stacks/Buckets/Connect, Follow, ⋯ (Share, Block, Report). Hide owner-only controls. | Visitors see a clean public profile | AC-9.1, 9.2 | P1–P4 |
| **P10 · Retire Manage stacks** | Remove the screen and its links; update Flow 2 entry points. | No dead ends to an old screen | – | – |
| **P12 · Search + Saved unsave + list memory** | Search box on Stacks and Saved past 6 items; bookmark unsave on Saved tiles; list/grid stored per device per tab. | Long lists are findable; unsaving is one tap | AC-10.1–10.4 | P4 |
| **P13 · Remove asks** | Remove the Ask record, `AskCard`, Ask sheet, "Answer with a stack" entry into Create, the private-answer warning, ask Activity items and the "Answers to your asks" notification setting. | No trace of asks anywhere in the app | Search the app for "ask" UI; Create opens only from +, drafts and Remix | – |
| **P11 · Docs + tests** | Apply `07-REPO-DOC-CHANGES.md`; e2e for pins, select-delete and drafts. | Docs and tests match the new profile | – | – |

Notes:

- Deleting keeps Flow 2's server behaviour. Bulk delete is one request that deletes all or none (Q14).
- The bottom navigation component must not change (AC-1.4).
