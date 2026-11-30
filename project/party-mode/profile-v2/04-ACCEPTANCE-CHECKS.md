# 04 · Acceptance checks (on a phone)

Run on a real phone (iOS Safari and Android Chrome), portrait, signed in as an owner with about 9 Stacks (2 Private/Unlisted), 3 drafts, 2+ buckets, 7+ saved Stacks, reposts, and 3 links. Ids match `06-TASKS.md`.

## Header, menu, navigation

- **AC-1.1** Open Profile. There's no Asking card, no Edit profile button, no Connect button and no share icon. A ⋯ circle sits top right.
- **AC-1.2** Tap ⋯. A sheet lists Edit profile, Share profile, Account and sign-in, Notifications (with its summary), Allow others to remix your stacks (switch), Blocked accounts, Help center, Terms and privacy policy, and a red Log out with clear space above it. Each row opens the same screen as today. Tapping the backdrop closes the sheet.
- **AC-1.3** Toggle the remix switch. It's pink with a white knob when on and grey when off. The setting saves.
- **AC-1.4** Switch through every tab. The bottom navigation never moves and looks exactly like it does on Home.

## Tab bar

- **AC-2.1** Tabs read Stacks ▾, Buckets, Saved, Reposts, Drafts ▾, Connect. Drafts shows no number.
- **AC-2.2** On a 390 px-wide phone, the right end of the bar fades with a › arrow. Tap it: the row slides left and a ‹ appears on the left.
- **AC-2.3** Tap Connect. The bar slides so Connect is fully visible.

## Connect

- **AC-3.1** Connect lists every link from Edit links. Each opens in a new tab. The owner sees Edit links below. Nobody sees a Message button.
- **AC-3.2** Remove every link. The owner's Connect shows "No links yet" and Edit links; a visitor no longer sees the Connect tab.

## Tiles and ordering

- **AC-4.1** Stacks show two per row as square cards with the theme band, title, first 3 lines, line count and date.
- **AC-4.2** Buckets, Saved and Reposts use the same cards. Buckets show a progress bar and "N of M done"; Saved and Reposts show the maker's @handle. Reposts show no note.
- **AC-5.1** Pinned Stacks come first with a "📌 Pinned" badge, and the rest are newest first. Publish a new Stack: it appears right after the pinned ones. Edit an older Stack and republish: its position doesn't change (date first published).
- **AC-5.2** Stacks ▾ shows Public, Private & unlisted, Show as list, Select stacks, with no Reorder and no Manage stacks. Private & unlisted shows the note and Private/Unlisted labels.
- **AC-5.3** Show as list turns tiles into rows. The menu now says Show as grid. Drafts keeps its own choice.

## Press and hold

- **AC-6.1** Press and hold an unpinned Stack for half a second. A sheet shows Move (faded, with the "Only pinned stacks…" note), Pin to top, Share, Delete stack. Starting to scroll instead doesn't open it. Letting go doesn't open the Stack.
- **AC-6.2** Pin to top: the toast confirms and the Stack moves into the pinned group. Pin a 4th: "You can pin up to 3. Unpin one first."
- **AC-6.2b** Hold a Private or Unlisted Stack: there's no Pin to top. Make a pinned Stack Unlisted: it drops out of the pinned group.
- **AC-6.3** Hold a pinned Stack › Move. A yellow bar appears, pinned tiles wiggle, others fade. Drag one pinned tile onto another and tap Done. The new pinned order survives a refresh.
- **AC-6.4** Hold › Share opens the share sheet. On a Private Stack you get the existing "This stack is private…" settings sheet instead.
- **AC-6.5** Hold › Delete stack › confirm. It disappears, the toast says "Stack deleted", and its link shows the unavailable page.

## Select

- **AC-7.1** Stacks ▾ › Select stacks. Check circles appear, the bar shows Cancel / Select all, and a disabled "Select stacks to delete" replaces the nav.
- **AC-7.2** Pick two. The button reads "Delete 2 stacks". Confirm, and both are gone with "2 stacks deleted".
- **AC-7.3** Select all, then Deselect all, works on the visible list only (Public or Private & unlisted).
- **AC-7.4** Cancel leaves everything as it was.
- **AC-7.5** With the network off, Delete 2 stacks › confirm: nothing is deleted, the toast says "Couldn't delete. Try again." and both stay selected.

## Drafts

- **AC-8.1** Drafts show as the same cards with a dashed Draft badge and "Edited …", newest first. An untitled draft reads "Untitled Stack".
- **AC-8.2** Tap a draft. The editor opens at Build with its content. Exit returns to Drafts with "Draft saved" and the card updated.
- **AC-8.3** Hold a draft: Edit and Delete draft only.
- **AC-8.4** Drafts ▾ › Select drafts › pick › Delete 1 draft › confirm. The draft is gone.
- **AC-8.5** Edit a live Stack and leave without publishing. It shows in Drafts as an ordinary draft; the live Stack is unchanged. Tapping it opens the editor in edit mode.

## Search, Saved, list memory

- **AC-10.1** With 7 or more Public Stacks, a search box sits above the tiles. Type part of a title: only matches show. Type nonsense: "Nothing matches “…”." With 6 or fewer, there's no box.
- **AC-10.2** Saved with 7+ items shows the same box ("Search saved stacks"). Switching tabs clears it.
- **AC-10.3** On Saved, tap a tile's bookmark. The tile disappears, the toast says "Removed from Saved", and the Stack doesn't open.
- **AC-10.4** Switch Stacks to list, reload the app: still list. Drafts keeps its own choice. On another device, the default (grid) shows.

## Keyboard (desktop browser)

- **AC-11.1** Tab to a tile: a pink focus ring and a ⋯ button appear. Tab again lands on ⋯; Enter opens the press-and-hold sheet. With a mouse or touch, the ⋯ never shows.
- **AC-11.2** On a focused tile, Enter opens it; Shift+F10 opens the sheet.

## Visitor

- **AC-9.1** Open someone else's profile (signed out and signed in). You see Follow, the tabs Stacks, Buckets (only if they have a Public one) and Connect, only Public Stacks (pinned first), and no ▾ menus, hold sheet or Select.
- **AC-9.2** Their ⋯ shows Share profile, Block and Report, each working as today.
