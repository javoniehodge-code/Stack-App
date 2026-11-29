# 04 · Acceptance checks (on a phone)

Run on a real phone (iOS Safari and Android Chrome) in portrait, signed in, unless noted. Each check is something a person can do and see. "AC-x.y" ids match the tasks in `06-TASKS.md`.

## Start and typing

- **AC-1.1** Tap + . The Build screen opens immediately with the keyboard up and the caret in "Name your Stack". There is no Title screen, no Next or Skip, and the progress label reads 1/2 · Build. One empty numbered item is already selected below the description. Finalize is grey.
- **AC-1.2** Type a title and press return. The caret moves to the description. Press return again. The caret moves into the empty item.
- **AC-2.0** Type "A" in an item heading and press return. The caret moves to A's subheading. Type a reason, press return: a new blank item appears. Press return again: it closes.
- **AC-2.1** Create items A, B, C (return twice after each heading: heading → subheading → next). Tap into A's heading, add "X", press return (caret to A's subheading), press return again. The caret lands at the end of B and **no new item appears between A and B**.
- **AC-2.2** On C (the last item) press return twice (heading → subheading → new item). A new blank item 04 appears. Press return again. The blank item disappears and nothing is selected.
- **AC-2.3** Create a blank item, then tap the description. The blank item disappears.
- **AC-2.4** On a blank item press backspace. It disappears and the caret is at the end of the item above. If that item has a subheading, the caret is at the end of the subheading.
- **AC-2.5** Select an item and tap **Done**. The card closes and no new item is created.
- **AC-2.6** Add a section after B, type "Centro", press return. The caret goes to C (the existing item under the heading). No new item is added.
- **AC-2.7** Clear a section heading and press backspace. The heading disappears and its items join the section above (or become ungrouped).
- **AC-2.8** Android with Gboard and iOS keyboard: every return-key behaviour above works the same (no stray new items, no line breaks stored).

## Selected item and toolbar

- **AC-3.1** The selected item is a white card with a dark outline and offset shadow, with no yellow tint. Done is the last thing inside the card. The toolbar is visibly below the card, not inside it.
- **AC-3.2** Open Tags. The tray appears under the toolbar, outside the card.
- **AC-3.3** There is no Edit button at the top right and no trash icon on any item or section.

## Location

- **AC-4.1** The toolbar shows Location as the last button. Tap it. The "Where is this Stack?" sheet opens.
- **AC-4.2** With a taco or bar title, the hint "Looks like a place Stack…" and "It's not about a place" show. Tap the link. The sheet closes and a toast confirms.
- **AC-4.3** Type "Mexico City" and Save. The toast reads "Location set to Mexico City", a 📍 Mexico City chip appears under the description, and the Location button is filled dark. Tap the chip and the sheet reopens with Remove.
- **AC-4.4** Finalize shows the city on the preview card. Finalize has no "Is this about a place?" question.
- **AC-4.5** Publish a Stack with no city. It publishes.

## Reordering

- **AC-5.1** Press and hold item 03 for about half a second. It lifts. Drag it to the top and let go. It is now 01, the others renumber, and the item is not left selected by the drop.
- **AC-5.2** Start a normal scroll on an item (move before half a second). The page scrolls and no drag starts.
- **AC-5.3** Drag an item into another section. It moves there.
- **AC-6.1** Select a section heading. ↑ and ↓ show in place of a trash icon. With ungrouped items above, ↑ moves the heading up past one item (that item joins the section). ↓ on the last section moves the heading down past its first item.
- **AC-6.2** With two headed sections, ↑ on the second swaps them whole (heading and items).
- **AC-6.3** ↑ is faded on a heading at the very top. ↓ is faded on a last section with no items.

## Finalize

- **AC-7.1** Tap Finalize. The screen shows the Stack as a feed card on a cream background, with the theme only on the card's top band and badge, and the caption "This is how your Stack looks in feeds". The top has only "2/2 · Finalize".
- **AC-7.2** With 4+ items, tap "See all N picks". The same card grows (no new screen). Scroll. The settings bar stays just above Edit/Publish. Tap "Show less" and the card shrinks.
- **AC-7.3** With a short Stack, the gap above the settings bar equals the gap below it.
- **AC-8.1** Tap THEME. The tab turns yellow and a panel slides up out of the bar, attached to it, over a dimmed card. The card band is still visible.
- **AC-8.2** Tap a colour. Only the card band (and badge) changes colour. The page background doesn't.
- **AC-8.3** Tap PRIVACY while Theme is open. The panel content swaps without closing.
- **AC-8.4** In CATEGORY pick Food & Drink and Travel & Places. They turn orange and mint (their Explore colours). The rest dim, and tapping a third shows "Pick up to 2 categories. Remove one first." The tab reads e.g. "Food +1".
- **AC-8.5** Close the panel with Done, by tapping the active tab, and by tapping the dimmed card. Each closes it smoothly.
- **AC-8.6** With Reduce Motion on, the panel opens and closes without animation.
- **AC-9.1** Edit and Publish are at the bottom, in the same place the Finalize button was on Build.
- **AC-9.2** Make the title 62 characters. Build shows a red counter. On Finalize, Publish is faded. Tap it and a toast reads "Title is 2 over 60 characters." There is no red box.
- **AC-9.3** Leave category, location and theme untouched and publish. It succeeds.
- **AC-9.4** Clear the title and tap Publish. The title sheet asks for one. Publish there is disabled until you type.
- **AC-9.5** Airplane mode, then Publish. The "Couldn't publish" sheet appears with Try again and Keep editing. Nothing is lost.
- **AC-9.6** ‹ Edit returns to Build with everything kept.

## Drafts and edit

- **AC-10.1** Type a few items, then Exit. You land on Profile › Drafts with "Draft saved". Reopen the draft: the same content is back on Build (or Finalize if you were there).
- **AC-10.2** Airplane mode while typing. The status turns into a red "Not saved · Retry". Reconnect. It saves.
- **AC-11.1** Manage stacks › Edit stack opens Build (1/2) with everything from the published Stack, including its location chip. All Build behaviours work (return keys, drag, Location, section arrows, white card).
- **AC-11.2** Tap Finalize. The preview and settings menu show the Stack's current theme, privacy and categories. Change the theme and a category. The bottom bar shows only ‹ Edit and Publish. There's no Save and no Share update anywhere.
- **AC-11.3** Tap Publish. The Published screen appears. Open the Stack: the new theme and categories show, the link is the same, and the Stack hasn't jumped to the top of any feed.
- **AC-11.4** Edit, then Exit without publishing. The live Stack is unchanged and Drafts shows "Unsaved edits to a published stack".

## Published screen and links

- **AC-12.1** After publishing, the screen shows Share your Stack, Start another stack and Done. Start another stack opens a fresh Build with the caret in the title. Done goes to Profile › Stacks with the Stack first.
- **AC-12.2** Add a second link to an item: two link chips show. A third is refused with "A pick can have up to 2 links. Remove one to add another." Typing `https://fuunji.jp` in a heading becomes a link once finished; "fuunji.jp" alone stays text.
