# 02 · The profile, screen by screen, and its rules

Screenshot numbers (`#05`) refer to `screenshots/NN-*.png`. **Agreed** means decided in design review on Nov 30. **Unchanged** means keep the repo spec's existing behaviour. **Q-numbers** point to the decisions in `05-DECISIONS.md`; don't invent an answer.

---

## 1. Owner profile (Profile in the nav bar)

### 1.1 Layout (#01)

1. **Top bar** (fixed): `stack.` wordmark, and on the right a **⋯ circle button** (36 px, white, 2 px ink border, 2 px ink offset shadow, three dots).
2. **Header** (scrolls): photo (64 px, ringed), name, @handle, "N Stacks · N Followers · N Following", bio. No buttons.
3. **Tab bar** (scrolls with the page): Stacks ▾ · Buckets · Saved · Reposts · Drafts ▾ · Connect.
4. **Tab content** (scrolls).
5. **Bottom navigation** (fixed): the app's standard bar, identical to every other screen (Home, Explore, +, Profile, Inbox). Profile is highlighted. It must never move or change on this screen.

### 1.2 ⋯ Profile menu (#24, #25)

Tapping ⋯ opens a bottom sheet (dimmed backdrop; tapping the backdrop closes it):

- **Edit profile** › (unchanged Edit profile sheet)
- **Share profile** › (the existing profile share card: Copy link, Share, Save image, More)
- ACCOUNT: **Account and sign-in** ›, **Notifications** › (shows the summary, e.g. "Weekly email")
- PRIVACY: **Allow others to remix your stacks** (switch; tapping the row toggles it), **Blocked accounts** ›
- SUPPORT: **Help center** ›, **Terms and privacy policy** ›
- a 20 px gap, then **Log out** (full-width red button; unchanged behaviour: back to Home signed out, toast "Logged out")

Every row opens the same screen it opens today.

### 1.3 Tab bar (#01, #14, #23)

- A rounded pill bar. The selected tab is a dark pill with light text; the others are text on the bar.
- It scrolls sideways. While tabs are hidden on the right, the right end fades and shows a **›** arrow; while hidden on the left, a **‹** arrow. Tapping an arrow slides the row about 60% of its width (about 280 ms, ease-out). With Reduce Motion, it jumps instead.
- Tapping a tab selects it and **slides it into view** (centred where possible). Tapping the already-selected **Stacks** or **Drafts** tab opens its ▾ menu.
- Switching tabs ends Select and Move modes and closes any menu.

### 1.4 Stacks tab (#01–#04)

- **Order:** pinned Stacks first (up to 3, in the owner's pin order), then every other Stack **newest first** by the date first published (Q4).
- **Grid** (default): 2 tiles per row (see 03 for the tile). Pinned tiles have a "📌 Pinned" badge. In the private list, tiles show "🔒 Private" or "🔗 Unlisted" instead of the date.
- **Stacks ▾ menu** (#02): **🌐 Public** (count, ✓ when selected) · **🔒 Private & unlisted** (count) · divider · **Show as list** (or **Show as grid**) · **Select stacks**. Choosing Private & unlisted renames the tab "🔒 Private ▾" and shows the note "🔒 Only you see this list. Unlisted stacks open for anyone with the link." (#03). Tap outside to close.
- **List view** (#04): rows with a 42 px theme square, title, "N lines · date" and a "📌 Pinned" tag. The same tap, hold and Select behaviour applies. The choice is per tab (Stacks and Drafts each remember their own, per device; Q11).
- **Tap** a tile: opens the Stack page (unchanged).
- Hint under the grid: "Press and hold a stack for Move, Pin, Share, Delete".

### 1.5 Press and hold a Stack (#05–#09)

- Press and hold a tile for **450 ms**. Moving more than 8 px first cancels it, so scrolling still works. A light haptic fires where supported. On desktop, **right-click** does the same. The release never also counts as a tap.
- A bottom sheet shows the Stack (theme square, title, "📌 Pinned · Nov 24" or the date) and four rows:
  - **Move**: only for a pinned Stack. For an unpinned one it's faded with the note "Only pinned stacks can be moved. The rest go by date." and does nothing.
  - **Pin to top** ("Up to 3 pinned stacks") / **Unpin**. Shown only for Public Stacks (and for a Stack already pinned); a pinned Stack made Private or Unlisted is unpinned automatically (Q5). The 4th pin shows the toast "You can pin up to 3. Unpin one first." New pins go to the end of the pinned group.
  - **Share**: opens the Stack's share sheet (Flow 4). For a Private Stack, follow the existing Flow 2 rule (open its settings sheet with "This stack is private. Make it public or unlisted to share it.").
  - **Delete stack** (red): the confirm sheet (1.7).
  - **Cancel** closes.
- **Move mode** (#08, #09): a yellow sticky bar "↕ Drag pinned stacks to reorder" with **Done**. Pinned tiles wiggle slightly and can be dragged onto each other's places; other tiles fade to 40% and can't be dragged. **Done** saves and toasts "Pinned order saved". Tapping a tile in Move mode does nothing.

### 1.6 Select and bulk delete (#10–#13)

- **Stacks ▾ › Select stacks** enters Select mode for the list on screen (Public, or Private & unlisted).
- A sticky bar: **Cancel** · "Select stacks" / "N selected" · **Select all** (becomes **Deselect all** when everything is selected).
- Each tile shows a check circle (top-left). Tapping toggles it; selected tiles get a pink outline.
- The bottom navigation is replaced by a red **Delete N stacks** button. It's disabled ("Select stacks to delete") until one is picked.
- Tapping it opens the confirm sheet (1.7). After deleting, Select mode ends and the toast reads "N stacks deleted".

### 1.7 Delete confirm (#12)

A bottom sheet with the title "Delete “{title}”?" or "Delete N stacks?", a one-line explanation (01 › Copy), a red **Delete stack(s)** button and **Cancel**. What deleting does is unchanged (Flow 2 › Delete): gone from the profile, feeds, search and others' Saved and Reposts; links show the unavailable page; others' pins keep their snapshots. A deleted pinned Stack also leaves the pinned group.

### 1.8 Drafts tab (#14–#19)

- The same tiles (or list) with a dashed **Draft** badge, "Untitled Stack" when there's no title, "No items yet" when empty, and "Edited 2h ago" under the line count. Sorted by **last edited, newest first**. Unpublished edits to a live Stack appear here as ordinary drafts (Q10); tapping one opens the editor in edit mode.
- **Tap** a draft: opens the editor at **Build** with that draft (Flow 1). Exit saves back to the draft and returns here with the toast "Draft saved". Publishing removes the draft and adds the Stack.
- **Press and hold**: **Edit**, **Delete draft**.
- **Drafts ▾**: Show as list / grid, **Select drafts** (same Select bar; "Delete N drafts"; confirm "Delete N drafts? Drafts can't be recovered after deleting.").
- No count on the tab.
- Hint: "Tap a draft to keep editing · press and hold for options". Empty: "No drafts. Anything you start and leave lands here."

### 1.9 Buckets, Saved, Reposts tabs (#20–#22)

- The same 2-per-row tiles, read-only on this screen: no hold menu, no Select, no list view.
- **Buckets:** footer "N picks" and "3 of 8 done", plus a green progress bar. Tap opens the bucket page (Flow 7).
- **Saved / Reposts:** footer "N lines" and the maker's @handle. Tap opens the Stack.
- **Buckets** tiles are a stand-in; the tab gets its own design later (Q6).
- **Saved:** each tile has a filled bookmark at top right; tapping it unsaves at once with the toast "Removed from Saved" (#21b). No filter box (Q7).
- **Reposts:** no repost note (Q8).

### 1.9a Search (Stacks and Saved) (#01b, #21)

- Appears above the tiles once the list on screen has **more than 6** items; hidden at 6 or fewer, in Move mode and for visitors.
- Placeholder "Search your stacks" / "Search saved stacks"; matches titles and lines as you type; ✕ clears. No match: "Nothing matches “{query}”."
- Cleared when you switch tabs.

### 1.9b Keyboard (#01c, #01d)

- Tiles are focusable. Enter or Space opens the tile. The Menu key or Shift+F10 opens the press-and-hold sheet.
- A focused tile shows a small ⋯ button ("More actions for {title}") at its top right; Tab moves onto it and Enter opens the same sheet. It's invisible to touch and mouse users.
- Saved tiles' bookmark is a real button ("Unsave {title}").

### 1.10 Connect tab (#23)

- A white card listing the owner's links from Edit links (unchanged fields: X, Instagram, TikTok, Facebook, email, custom link, featured websites). Each row shows an icon tile, name, handle/URL and ↗, and opens the link in a new tab.
- Owner: an **Edit links** button below (the existing Edit links sheet).
- No Message button.
- No links: the owner sees "No links yet" and Edit links; visitors don't see the Connect tab (Q9).

## 2. Visitor profile (anyone else, signed in or out) (#26–#29)

- Top bar: Back (when pushed) and a **⋯** button (label "More options").
- Header: photo, name, handle, counts (if the owner allows), bio, then **Follow {first name}** / **Following** (sign-in required). There's no Connect button.
- Tabs: **Stacks**, **Buckets** (only if they have a Public bucket), **Connect**. No ▾ menus, hold menu or Select.
- Stacks: only Public Stacks, pinned first then newest, in the same tiles.
- **⋯ menu** (#29): **Share profile**, **Block** (existing confirm), **Report** (existing report sheet).

## 3. Rules

| Rule | Value |
| --- | --- |
| Max pinned Stacks | 3 per profile, Public Stacks only (Q5) |
| Pinned order | Owner-defined via Move; persisted server-side |
| Unpinned order | Newest first by date first published (Q4) |
| Long-press | 450 ms; >8 px movement cancels; right-click equivalent |
| Select scope | The list on screen only (Public, or Private & unlisted, or Drafts) |
| Select all | Selects every item in that list (Proposed: including ones below the fold) |
| Delete | Always confirmed; irreversible for Stacks (unchanged Flow 2); drafts irreversible |
| Layout preference | Per device, per tab (Stacks, Drafts), grid by default (Q11) |
| Visitor tabs | Stacks, Buckets (if any Public), Connect |
| Settings | All existing settings, reached from ⋯ |

## 4. Loading, errors, recovery (unchanged rules, applied here)

- Loading a tab shows skeleton tiles in the same 2-up grid.
- A failed delete, pin or move shows a toast ("Couldn't delete. Check your connection and try again."), restores the previous state.
- Bulk delete is all or nothing (Q14): if any delete fails, none are deleted, the toast says "Couldn't delete. Try again." and the selection stays.
- Offline: hold and Select still open, but Delete, Pin and Move show the failure toast.
