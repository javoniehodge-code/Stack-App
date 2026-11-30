# 01 · What changed on the profile

This compares the **previous profile** (the repo's `docs/stack-spec.md` › *Flow 8*, `origin/main` **da41a88**) with the **new agreed profile** (prototype: Claude Design canvas › page **Profile v2 - Party Mode**, version `1796060242-e961`).

Anything not listed here is unchanged. That includes Edit profile and its photo flow, Edit links fields, Account and sign-in, Notifications, Delete account, Blocked accounts, Reporting, Remix, the Stack page, bucket pages and all server rules.

## At a glance

| Area | Before | Now |
| --- | --- | --- |
| Top-right control | Share icon → profile share sheet (Copy link, Share, Save image, More, **Settings**, **Log out**) | **⋯ circle button** (same style as More options on a Stack page) → **profile menu sheet** with Edit profile, Share profile, every setting, and Log out |
| Header buttons | **Edit profile** and **Connect ▾** under the bio | **None.** Edit profile is in ⋯; Connect is a tab |
| Asking card | Under the header, above the tabs | **Removed**. Asks are retired from Stack entirely (Q1) |
| Tabs (owner) | Stacks ▾, Buckets, Saved, Reposts, Drafts **· N** | **Stacks ▾, Buckets, Saved, Reposts, Drafts ▾, Connect**. Drafts has **no count** |
| Tab bar | Pill bar that silently overflowed | Same pill bar. When tabs are hidden on one side, that edge fades and shows a **‹ / › arrow** that slides the row. A tapped tab slides into view |
| Tabs (visitor) | Stacks, Buckets (if public), Reposts | **Stacks, Buckets (if public), Connect** |
| Stacks order | Manual order (Reorder mode) with one **featured** Stack first | **Up to 3 pinned** Stacks first (in the owner's order), then **newest first** by date first published (Q4) |
| Stacks ▾ menu | Public · Private & unlisted · **Reorder** · **Manage stacks** | Public · Private & unlisted · **Show as list / Show as grid** · **Select stacks** |
| Featured Stack | Feature sheet: one Public Stack with a caption | **Replaced by pins** (no caption). Featured Stack migrates to pin 1 (Q2) |
| Per-Stack actions | None on the profile (Manage stacks for visibility, delete on the Stack's settings sheet) | **Press and hold** a tile → **Move** (pinned only), **Pin to top / Unpin**, **Share**, **Delete stack** |
| Bulk delete | Not possible | **Select stacks / Select drafts** → check tiles → **Delete N stacks** → confirm |
| Layout | Grid only | **Grid or list** per tab (Stacks, Drafts) |
| Drafts tab | Text rows: title, "Draft · N lines", Delete | **Same tiles as Stacks** with a dashed "Draft" badge and "Edited 2h ago". Tap opens the editor. Hold: Edit / Delete draft. Drafts ▾: list/grid, Select drafts |
| Buckets, Saved, Reposts tabs | Bucket cards with check-offs / text rows / note rows | **Same 2-per-row tiles.** Buckets show progress and "3 of 8 done". Saved and Reposts show the maker's @handle. Saved has a bookmark that unsaves; Stacks and Saved get a search box past 6 items. Buckets tiles are a stand-in. See Q6–Q8 |
| Connect | Dropdown under the header | **Connect tab**: link rows (icon, name, handle, ↗) plus **Edit links** for the owner. **No Message button** |
| Log out | A row in Settings | Red full-width button at the bottom of the ⋯ sheet, with space above |
| Remix switch | Ink-bordered switch | Pink track with a white knob when on; grey track when off |
| Settings › Manage stack visibility | Present | **Removed**, along with the Manage stacks screen (Q3) |

## Removed (do not build)

- The Asking card and the "Need a rec? Ask your followers." prompt on the profile.
- The Edit profile and Connect ▾ buttons under the bio.
- The share icon at the top right, and Settings / Log out inside the share sheet.
- The Drafts count badge.
- Stacks ▾ › **Reorder** (and its yellow "Reordering…" bar) and **Manage stacks**.
- The Feature sheet and its caption.
- The Manage stacks screen (Q3).
- Asks everywhere: Ask sheet, Asking card, Past asks, Answer with a stack, private-answer warning, ask notifications (Q1).
- The Saved filter box and the repost note (Q7, Q8).
- Settings › **Manage stack visibility**.
- The Message button on the Connect tab (never shipped; it was in an earlier prototype).
- Reposts tab for visitors.

## Copy

| Where | Text |
| --- | --- |
| ⋯ button label | Profile options and settings (owner) / More options (visitor) |
| Menu groups | (none) · Account · Privacy · Support · (Log out) |
| Stacks ▾ items | Public · Private & unlisted · Show as list / Show as grid · Select stacks |
| Drafts ▾ items | Show as list / Show as grid · Select drafts |
| Hold sheet (Stack) | Move · Pin to top / Unpin · Share · Delete stack |
| Move disabled note | Only pinned stacks can be moved. The rest go by date. |
| Pin sub-label | Up to 3 pinned stacks (Public Stacks only; the row is hidden on Private and Unlisted) |
| Pin limit toast | You can pin up to 3. Unpin one first. |
| Pin toasts | Pinned to the top of your profile / Unpinned |
| Move bar | ↕ Drag pinned stacks to reorder · Done → toast "Pinned order saved" |
| Hold sheet (draft) | Edit · Delete draft |
| Select bar | Cancel · "N selected" / "Select stacks" · Select all / Deselect all |
| Delete button | Delete N stacks / Delete N drafts (disabled: "Select stacks to delete") |
| Confirm (stacks) | Delete N stacks? · This removes them from your profile, feeds and search, and shared links stop working. This can't be undone. |
| Confirm (drafts) | Delete N drafts? · Drafts can't be recovered after deleting. |
| Done toasts | Stack deleted / N stacks deleted / Draft deleted / N drafts deleted |
| Draft meta | Edited just now / 2h ago / yesterday / 3 days ago |
| Hints under grids | Press and hold a stack for Move, Pin, Share, Delete · Tap a draft to keep editing · press and hold for options |
| Empty states | No stacks yet. · No private or unlisted stacks. · No drafts. Anything you start and leave lands here. · No buckets yet. · Nothing saved yet. · No reposts yet. |
| Search placeholder | Search your stacks · Search saved stacks |
| No search match | Nothing matches “{query}”. |
| Unsave toast | Removed from Saved |
| Bulk delete failure | Couldn't delete. Try again. |
| Connect, no links (owner) | No links yet · Edit links |
| Keyboard ⋯ label | More actions for {title} |
