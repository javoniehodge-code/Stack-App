# 07 · Targeted changes to the repository docs

**Base:** `javoniehodge-code/stack-app` `origin/main` at **da41a88**. Line numbers are hints at that commit; match on the quoted section and text. Change only profile-related text and leave every other repo edit alone. **[Qn]** names the decision in `05-DECISIONS.md` behind a change. All are decided; apply every change. Section D removes asks.

---

## A. `docs/stack-spec.md`

### A1. Flow 8 › **Own profile** bullets (lines ~566–575)

Replace the whole bullet list (Top bar … Drafts) with:

> - **Top bar (Agreed Nov 30):** the stack. wordmark and a ⋯ circle button (the same style as More options on a Stack page). It opens the **profile menu** sheet: Edit profile, Share profile; Account: Account and sign-in, Notifications (summary); Privacy: Allow others to remix your stacks (switch), Blocked accounts; Support: Help center, Terms and privacy policy; then, after a gap, a red **Log out** button.
> - **Header:** photo, name, @handle, "N Stacks · N Followers · N Following", bio. No Edit profile button, no Connect button and no Asking card (Agreed Nov 30).
> - **Tabs (Agreed Nov 30):** Stacks ▾, Buckets, Saved, Reposts, Drafts ▾ (no count), Connect. The pill bar scrolls sideways; a fading edge with a ‹ / › arrow shows there's more, and a tapped tab slides into view.
> - **Stacks:** two tiles per row. Up to **3 pinned** Stacks first (owner's order), then newest first by date first published (later edits don't move a Stack). Only Public Stacks can be pinned; a pinned Stack made Private or Unlisted is unpinned. **Stacks ▾**: Public · Private & unlisted · Show as list / grid · Select stacks.
> - **Press and hold a Stack** (~0.45 s; right-click on desktop): Move (pinned only; drag to reorder pins), Pin to top / Unpin (max 3; hidden on Private and Unlisted), Share, Delete stack (confirmed).
> - **Select:** Select stacks / Select drafts → check tiles → **Delete N** → confirm. All or nothing: if any fails, none are deleted, toast "Couldn't delete. Try again.", selection stays. List or grid is remembered per device, per tab.
> - **Drafts:** the same tiles with a Draft badge and "Edited …", newest edit first. Unpublished edits to a live Stack appear here as ordinary drafts. Tap opens the editor at Build. Hold: Edit, Delete draft.
> - **Buckets, Saved, Reposts:** the same two-up tiles (Buckets tiles are a stand-in, redesigned later). Saved tiles have a bookmark; tapping it unsaves (toast "Removed from Saved"). No repost note.
> - **Search:** Stacks and Saved show a search box once that list has more than 6 items. No other filters.
> - **Keyboard:** a focused tile shows a ⋯ button that opens the press-and-hold menu; Enter/Space opens the tile; Menu key or Shift+F10 opens the menu.
> - **Tablet and desktop:** 3–4 tiles per row, tabs fit without scrolling, ⋯ at the header's right, right-click for the menu (design pass later).
> - **Connect:** the links from Edit links, plus Edit links for the owner. No Message button. No links: the owner sees "No links yet" + Edit links; visitors don't see the tab.

(The full wording is in this package's `reference/LIVING-SPEC-REFERENCE-ONLY.md` › Flow 8 › Own profile.)

Replace the **Feature sheet** bullet with: "**Featured Stack:** removed (Agreed Nov 30); pins replace it, with no caption. On migration an existing featured Stack becomes pin 1." **[Q2]**

### A2. Flow 8 › **Public profile** (line ~579)

Replace "only Public Stacks, the featured Stack, Stacks and Reposts tabs" with "only Public Stacks (pinned first, then newest), and the tabs Stacks, Buckets and Connect (Agreed Nov 30; Reposts are no longer shown to visitors)". Add: "There is no press and hold, Select or Stacks menu for visitors."

### A3. Flow 8 › **Another user's profile** (line ~583)

Replace "Back, share icon, … **Connect ▾**, featured Stack, and Stacks / Buckets / Reposts tabs" with "Back, a ⋯ circle button, name, handle, counts (if shown), **Follow {first name}** / **Following**, and the Stacks / Buckets / Connect tabs".

### A4. Flow 8 › **Profile share sheet** paragraph (line ~585)

Replace it with:

> **Profile menu (⋯).** Own profile: see Top bar. Someone else's: **Share profile** (the existing share card: Copy link, Share, Save image, More), **Block** (existing confirm and effects), **Report**.

### A5. Flow 8 › **Settings and privacy** (line ~615)

Delete "Manage stack visibility;" **[Q3]**. Add at the start: "Reached from the ⋯ profile menu (Agreed Nov 30)."

### A6. Flow 8 › **Manage stacks** (line ~634) **[Q3]**

Delete the section. Rename the Flow 8 heading (line 560) to "Flow 8: Profiles, remix and settings".

### A7. Flow 8 › **Test examples** (lines ~638–644)

Replace the Reorder and Feature examples with:

> - Pin three Stacks, then try a fourth: "You can pin up to 3. Unpin one first." Hold a pinned Stack › Move, drag it first, Done: the order survives a refresh.
> - Select stacks, pick two, Delete 2 stacks, confirm: both are gone and their links show the unavailable page.
> - Tap a draft: the editor opens at Build; Exit returns to Drafts with "Draft saved".
> - Signed out, with 3 Public, 1 Unlisted and 1 Private Stack: 3 Stacks, and only the Stacks, Buckets (if any Public bucket) and Connect tabs.

### A8. Flow 9 › Asks **[Q1]**

See section D.

### A9. Flow 7 › **Profile › Buckets tab** (line ~522) **[Q6]**

Replace the full-card description with: "Two-up bucket tiles (emoji band, name, first items, progress bar, 'N picks · M of N done'), a stand-in until the Buckets tab is redesigned. Tapping opens the bucket page, where items are checked off."

### A10. Global rules › **Back** (line ~112)

Remove "Manage stacks," from the list **[Q3]**.

### A11. Responsive › desktop **Profile** bullet (line ~189) **[Q12]**

Replace "Follow / Connect / Share in one header row; the Asking card sits to the right; … 3-column grid" with "Follow (visitor) and ⋯ in the header row; tabs below, fitting without arrows; tiles in a 3- or 4-column grid; right-click a tile for the press-and-hold menu (Agreed; design pass later)".

### A12. Flow 2 (lines ~275, 276, 284, 317–319, 326) **[Q3, Q10]**

- 275: delete the Manage stacks bullet.
- 276: "Profile › Drafts or Manage stacks › Drafts" → "Profile › Drafts".
- 284: "returns to Manage stacks" → "returns to the Stack page".
- 317 (Delete stack): add "Stacks can also be deleted from the profile: press and hold › Delete stack, or Select stacks › Delete N (both confirmed)."
- 319: "Drafts are deleted from Profile › Drafts or Manage stacks › Drafts with **Delete**. Proposed default: … Undo" → "Drafts are deleted from Profile › Drafts: press and hold › Delete draft, or Select drafts › Delete N, after a confirm sheet."
- 326: "Manage stacks › Drafts" → "Profile › Drafts".

### A13. Worked example step 11 (line ~823) **[Q3]**

"Renata opens Manage stacks › Edit stack" → "Renata opens the Stack from her profile and taps Edit stack".

### A14. Screen-by-screen coverage (lines ~905–925)

| Row | Replace with |
| --- | --- |
| Own profile (Asking card, Stacks, Buckets, Saved, Reposts, Drafts) | Own profile (⋯ menu, Stacks ▾, Buckets, Saved, Reposts, Drafts ▾, Connect; hold sheet; Select; delete confirm) |
| Public profile (with public Buckets tab and asks) | Public profile (Stacks, Buckets, Connect) |
| Another user's profile (Asking card, Stacks, Buckets, Reposts) | Another user's profile (⋯, Follow, Stacks, Buckets, Connect) |
| Connect dropdown | Connect tab |
| Feature sheet | delete row **[Q2]** |
| Ask sheet, Asking card, Past asks | delete row **[Q1]** |
| Inbox: Activity (incl. ask notifications) | Inbox: Activity **[Q1]** |
| Removed: Home Ask the group, … | add "all asks (Asking card, Ask sheet, Past asks), Manage stacks screen, Feature sheet" after "Home Ask the group," |
| Profile share sheet (own: … Settings, Log out; other: plus Report and Block) | Profile menu ⋯ (own: Edit profile, Share profile, settings, Log out; other: Share profile, Block, Report) |
| Manage stacks | delete row **[Q3]** |

## B. `docs/user-flows/delete-stack.md`

- Line ~7: add "…or from the profile: press and hold the Stack › Delete stack, or Select stacks › Delete N. Both ask first."
- Line ~11: "profile, featured slot, Manage stacks," → "profile (including its pin),".
- Line ~15: replace with "The owner deletes drafts in Profile › Drafts (press and hold › Delete draft, or Select drafts › Delete N), after a confirm sheet. Removing an edit draft leaves the live Stack…" (keep the rest of the sentence).

## C. `docs/user-flows/edit-stack.md` (line ~5) and `stack-visibility.md` (line ~15) **[Q3]**

Remove "or in Manage stacks".

## D. Remove asks **[Q1]** (`docs/stack-spec.md` unless noted)

| Where (line at da41a88) | Change |
| --- | --- |
| Scope › In scope for v1 (~20) | Delete "asks on profiles;" |
| Data model table, **Ask** row (~41) | Delete the row |
| Data model **Activity** type list (~43) | Remove "ask" from the type list |
| Other records (~104) | Delete the sentence starting "Ask: owner, text (≤100)…" |
| Signed-out table, **Answer an ask** row (~144) | Delete the row |
| Flow 1 › Who and where (~216) | Delete "\"Answer with a stack\" on an ask (Flow 9);" |
| Notification settings › What to notify me about (~630) | Delete "Answers to your asks," |
| Flow 9 heading (~646) | "Flow 9: Asks, send picks, Inbox" → "Flow 9: Send picks and Inbox" |
| Flow 9 intro (~648) | "friends ask for recommendations, people answer with Stacks, send single picks to each other, and see" → "people send single picks to each other and see". Add below: "**Asks: removed** (Agreed Nov 30). There is no Ask sheet, Asking card, Past asks, Answer with a stack, private-answer warning or ask notification anywhere in Stack." |
| Flow 9 › **Asks (on profiles)** (~650–662) | Delete the heading and everything up to **Send a pick** (Where, Posting, Who sees it, The card, Answer with a stack, Private answer warning, Answering your own ask) |
| Flow 9 › Test examples (~682) | Delete "Tap Answer with a stack on June's ask…" |
| Reusable components (~785) | Remove **AskCard** |
| Decision log C-6 (~863) | Append "; superseded Nov 30: asks removed" to the decision |
| Decision log D-9 (~883) | Append ". Superseded Nov 30: asks removed from Stack" |
| Coverage table (~910–935) | See A14 |
| Required screens paragraph (~937) | Remove "asks," and "Private-answer warning," from the designed list |
| `docs/user-flows/create-stack.md` (~5) | "Start from **Create**, an existing draft, **Remix**, or **Answer with a stack**." → "Start from **Create**, an existing draft, or **Remix**." |

Planning docs (`drafts-rollout.md`, `create-flow-checklist.md`, `party-mode-*.md`, `create-flow-v4-plan.md`) are history; leave them.

