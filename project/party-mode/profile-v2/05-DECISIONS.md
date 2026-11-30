# 05 · Decisions

Everything below was decided in design review on Nov 30. **Nothing is open.** Q-numbers are kept because the other files and the tasks refer to them.

## Core decisions

| Topic | Decision |
| --- | --- |
| Header | Remove the Asking card, Edit profile and Connect buttons. The ⋯ circle replaces the share icon and holds Edit profile, Share profile, all settings and Log out |
| Tabs | Stacks ▾, Buckets, Saved, Reposts, Drafts ▾ (no count), Connect. Keep the pill bar; add ‹ / › arrows when there's more |
| Connect | A tab with the owner's links (+ Edit links for the owner). **No Message button** |
| Tiles | The original 2-per-row cards, on every tab |
| Pins | Up to **3** pinned Stacks first, then by date. **Move** = drag among pinned Stacks only |
| Press and hold (Stack) | Move, Pin, Share, Delete |
| Press and hold (draft) | Edit, Delete |
| Bulk delete | Select stacks / Select drafts from the ▾ menus, then Delete |
| Stacks ▾ | Public, Private & unlisted, Show as list / grid, Select. **Reorder and Manage stacks removed** |
| Drafts | Same cards as Stacks; tapping opens the editor |
| Visitor tabs | Stacks, Buckets, Connect |
| Bottom navigation | Exactly the app's existing bar, untouched |
| Settings look | Log out is a red button with space above; the remix switch is pink/white (on) and grey/white (off) |

## Resolved questions

| # | Question | Decision |
| --- | --- | --- |
| **Q1** | Asks lost their home when the Asking card went. | **Asks are removed from Stack completely**: no Ask sheet, Asking card, Past asks, "Answer with a stack", private-answer warning, ask notifications or "Answers to your asks" setting. Drop the Ask record and `AskCard`. See `07` › D. |
| **Q2** | Featured Stack vs pins. | **Pins replace the featured Stack.** Migrate an existing featured Stack to pin #1; drop the caption. The label is **"Pin to top"** (always "to top", so it can't be confused with pinning a pick to a bucket list). |
| **Q3** | Manage stacks is no longer reachable. | **Remove the screen.** Edit and visibility come from each Stack's own pill (Flow 2). Leaving an edit with no changes returns to the Stack page. Edit drafts appear in Profile › Drafts. |
| **Q4** | "By date": publish or last update? | **Date first published.** Edits never reshuffle the profile. |
| **Q5** | Can Private / Unlisted Stacks be pinned? | **Public only.** "Pin to top" is hidden on Private and Unlisted Stacks (#06b). A pinned Stack that becomes Private or Unlisted is unpinned automatically. |
| **Q6** | Buckets tab loses full bucket cards. | **Tiles are a stand-in.** Build them as shown; the Buckets tab gets its own design pass later. Tapping opens the bucket page. |
| **Q7** | Saved tab loses its filter box and unsave. | **No filters.** A **search box** appears on **Stacks and Saved once that list has more than 6 items** (#01b, #21). Each Saved tile has a filled bookmark; **tapping it again unsaves** (toast "Removed from Saved", #21b). |
| **Q8** | Reposts tab loses the repost note. | **Drop it.** Repost tiles show the Stack and the maker's @handle only. |
| **Q9** | Connect with no links. | Owner: "No links yet" + Edit links. Visitors: the Connect tab is hidden. |
| **Q10** | Where edit drafts live. | **In Drafts, as ordinary drafts** (same "Draft" badge). Tapping opens the editor in edit mode. |
| **Q11** | How list/grid is remembered. | **Per device, per tab.** |
| **Q12** | Tablet and desktop. | 3–4 tiles per row, the tab bar fits without arrows, ⋯ at the header's right, right-click opens the press-and-hold menu. A design pass comes later. |
| **Q13** | Keyboard and screen-reader access to press and hold. | Each tile has a small **⋯ button that appears only when the tile has keyboard focus** (#01c), labelled "More actions for {title}". Enter on it opens the same sheet (#01d). Enter or Space on the tile opens it; the Menu key or Shift+F10 opens the sheet. Touch users never see the button. |
| **Q14** | Bulk delete failures. | **All or nothing.** If any delete fails, none are deleted; toast "Couldn't delete. Try again." and keep the selection. |
