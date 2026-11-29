# 07 · Targeted changes to the repository docs

**Base:** `javoniehodge-code/stack-app` `origin/main` at **9815dff**. Line numbers are hints at that commit; match on the quoted section and paragraph, not the number. Only create-flow text changes here. Leave every other spec edit in the repo as it is. Where a change depends on an open question, it is marked **[waits on Qn]**.

---

## A. `docs/stack-spec.md`

### A1. Flow 1 intro (line ~213)

Replace the sentence starting "A signed-in user turns an idea into a published Stack in four steps…" with:

> A signed-in user turns an idea into a published Stack in two steps: Build and Finalize. Nothing is visible to anyone else until Publish succeeds.

### A2. Flow 1 › **Who and where** (line ~215)

Change the last sentence "…land in step 1 after signing in." to "…land on Build after signing in."

### A3. Flow 1 › **Step 1: Title** and **Step 2: Description** (lines ~217–219)

Delete both paragraphs and insert:

> **Start (Agreed).** Create opens straight into Build; there are no Title or Description steps. The caret is in the title field ("Name your Stack", up to 60 characters, one line). Below it are the description (optional, up to 160 characters, live counter) and one empty numbered item, already selected. Enter in the title moves to the description; Enter in the description moves to the first item. The title can stay empty while building; it reads "Untitled Stack" until Publish asks for one. Progress reads 1/2 · Build.

### A4. Flow 1 › **Step 3: Build** (line ~221)

Rename to **Step 1: Build.** and drop "The editor opens with one empty numbered pick focused." Then, in its bullet list:

- **Format menu** bullet (line ~223): delete the sentence "Enter on an item adds another item of the same format; Enter on an empty item leaves it."
- After the Format menu bullet, insert two bullets:
  - **Selected item (Agreed):** the item being edited sits in a white card (2px ink border, 4px ink offset shadow, no tint) that ends right below its Done button. The toolbar and any tray sit outside, below the card.
  - **Typing keys (Agreed, like Apple Notes):** Enter in a heading with text moves to that item's subheading. Enter in the subheading moves to the end of the next item in the same section; it never inserts one in between. On the last item of a section it adds a new item of the same format. Enter in a section heading goes to the section's first item, or adds one if the section is empty. Enter on an empty item closes and removes it. Backspace in an empty item removes it and puts the caret at the end of the item above (in its subheading if it has one), or in the description. Backspace in an empty subheading goes to the heading. Backspace in an empty section heading removes the section; its items join the section above (or become ungrouped). Tapping away from an empty item removes it. Done closes the item and never adds one. Phone keyboards' return key must behave the same.
- **Toolbar above the keyboard** bullet (line ~224): change the order to "Section, Numbered, Bulleted, Link, Tags, Location", and add "It sits below the selected item's card."
- **Link sheet** bullet: **no change** (2 links per pick and auto-links; confirmed Nov 29).
- Insert after the Link sheet bullet:
  - **Location (Agreed):** one city for the whole Stack (≤80), optional. The toolbar's Location opens "Where is this Stack?" with Save, Cancel, Remove (when set) and, for place-like titles, "It's not about a place". Once set, the button is filled and a 📍 chip under the description reopens the sheet. Replaces Finalize's "Is this about a place?".
  - **Reorder (Agreed):** press and hold an item or section (about 0.3 s), then drag; a pink outline marks the drop spot; moving more than 8 px first cancels the drag so scrolling works. A selected section heading shows ↑ ↓ (no trash): ↑ swaps with a headed section above, or moves the heading up past one ungrouped item; ↓ swaps with the section below, or (last section) moves the heading below its first item. A button fades only when nothing can move. Keyboard: Alt+↑ / Alt+↓.
- **Edit (top right…)** bullet (line ~227): **delete** (no Edit menu, no Reorder or Delete modes, no trash icons). **[Undo note waits on Q3]**
- **Review** bullet (line ~229): replace with "**Finalize** (bottom) goes to step 2. It is disabled until there is at least one item."

### A5. Flow 1 › **Step 4: Finalize** and its bullets (lines ~231–239)

Replace the paragraph and all its bullets (Theme card, Is this about a place?, Who can see this stack, Category tags, Arrange, Preview, Back to Build) with:

> **Step 2: Finalize (Agreed).** Opens straight into a preview. The top shows only "2/2 · Finalize". The bottom bar sits where Build's Finalize button is: **‹ Edit** (back to Build, everything kept) and a full-width **Publish**.
>
> - **Preview:** the Stack as its feed card on the cream page. The theme shows only on the card's top band (colour + emoji wallpaper) and the picks badge. Caption "This is how your Stack looks in feeds". The card shows the first 3 items; **See all N picks ↓** lengthens the same card (no new screen); **Show less ↑** shortens it.
> - **Settings menu (all optional):** a bar under the card with three tabs showing current values: Theme, Privacy, Category. A tab opens a panel that rises out of the bar over the card (they share one border; ~300 ms reveal; Reduce Motion: none), with a title and Done; the card dims slightly. Close with Done, the active tab, a tap on the card, or Escape. The bar is centred between the card and the bottom bar when there's room and sticks above the bottom bar when the card is long.
> - **Theme:** two sideways-scrolling rows: 6 colours, 12 emoji; suggested from the title.
> - **Privacy:** Public (default), Unlisted, Private, with their one-line descriptions.
> - **Category:** optional, up to 2 of the 12 platform categories as text-only pills in two sideways-scrolling rows. A selected pill fills with the category's own colour (as on its Explore card) with an ink outline (Agreed Nov 29). These feed Explore and search and show after the date on the Stack (unchanged).

### A6. Flow 1 › **Publish** (lines ~241–247)

- Keep the first paragraph (what publishing needs).
- Replace check 1 with: "1. Any content-rule problem: Publish looks faded; tapping it shows a toast with the first problem (e.g. "Title is 8 over 60 characters.", "+N more" when several). The problems are already marked in red on Build. There is no 'Fix N things' box."
- Keep "City is 5 over 80 characters." in the examples: the city keeps its limit.
- Check 3: replace "on failure stay on Finalize with "Couldn't publish…"" with "on failure show the Couldn't publish sheet (Try again, Keep editing) described in Flow 2 › Loading and error states".
- Replace "The Publish button looks disabled while check 1 fails and shows the reason under it." with "Publish looks faded while check 1 fails."

### A7. Flow 1 › **Test examples** (line ~260)

Replace the first bullet (Place = Yes, blank city) with: "Create "Late-night tacos in CDMX" with 3 numbered picks, set Location "CDMX", leave category empty, tap Publish. Expect it to publish and appear first on Profile › Stacks and in a follower's Following feed." Add: "Type A, B, C; edit A and press return. Expect the caret at the end of B and still 3 items." (See `04-ACCEPTANCE-CHECKS.md` for the rest.)

### A8. Flow 2 › **Edit** and its bullets (lines ~279–284) (decided Nov 29)

Replace the "**Edit stack** opens the editor at Build…" paragraph **and** the **Save changes** / **Share update** bullets with:

> **Edit stack (Agreed Nov 29).** Editing mirrors creating. Edit stack opens Build (step 1) with the published content (title, description, sections, items, links, tags, location). All Flow 1 tools, keys and limits apply. The header shows "Editing a published stack" and "No changes yet", then "Unsaved changes". **Finalize** (step 2) starts from the Stack's theme, privacy and categories, with the same preview and settings menu. The only action is **Publish**: same checks as Flow 1. On success the live Stack is replaced (same link), updatedAt is set, and the Published screen shows. It does not move the Stack in any feed. Only a change to the title, description or picks marks the Stack "Updated". The Couldn't publish sheet and the two-device conflict dialog apply. There is no Save changes and no Share update.

In **Backing out** (line ~284): "until Save changes or Share update" → "until Publish".

### A8b. Remove Share update everywhere else in `stack-spec.md` (decided Nov 29)

| Where (line ~) | Change |
| --- | --- |
| Core concepts › Stack row (31) | Drop `sharedAt` + update note from the fields list |
| Content rules › drafts bullet (79) | "(and at Save changes)" → "(including publishing an edit)" |
| Existing content paragraph (86) | "before Save changes" → "before Publish" |
| Stack lifecycle table (205–206) | Row "Save changes (Flow 2)" → "Publish an edit (Flow 2)"; delete the "Share update (Flow 2)" row |
| Change visibility table, To Public (309) | Delete "; use Share update for that" |
| Flow 2 test examples (323–324) | Replace with: "Edit a Public Stack's third pick, Finalize, Publish: a visitor reloading the link sees the new text; it doesn't jump to the top of the feed." and "Edit a Stack's theme and categories on Finalize and Publish: the Stack page shows them; the Published screen offers Share your Stack, Start another stack and Done." |
| Flow 3 › Stack detail › Header strip (349) | Delete the "Updated: note" banner clause |
| Flow 5 › feed card list (427) | Delete the bullet "'Updated: note' banner when the owner shared an update." |
| Responsive table › Editing after publication (733) | "Same two steps as creating (Build → Finalize); the only action is **Publish**; header 'Editing a published stack', 'No changes yet' / 'Unsaved changes'." |
| Reusable components (787) | Remove ShareUpdateSheet (see A10) |
| Worked example step 11 (824–827) | See A11 |
| Screen-by-screen coverage (936) | "Edit mode: Save changes, Share update and note sheet" → "Edit mode: same Build → Finalize → Publish as creating" |

### A9. Build handoff › **Responsive behavior** table (lines ~719–733)

| Row | Phone column: replace with |
| --- | --- |
| Editor shell | Full screen. Top bar: Exit, save status pill, Save draft. Progress label (2 steps). Bottom bar in the same place on both steps: Build has **Finalize**; Finalize has ‹ Edit and **Publish**. |
| Title and Description steps | Rename row to **Start (title and description)**: no separate steps; Build opens with the caret in the title; Enter moves title → description → first item. |
| Build: items | …append: "The selected item is a white card (2px ink border, 4px offset shadow) ending under its Done button." |
| Build: format toolbar | Sits directly below the selected item's card: Section, Numbered, Bulleted, Link, Tags, Location, and a chevron to hide it. (Desktop column: "same six buttons".) |
| Reordering | Press and hold, then drag items and sections; pink drop outline. A selected section heading has ↑ ↓. No Edit menu, no item arrows. (Desktop: drag handle on hover; Alt+↑/↓; Proposed.) |
| Finalize | Feed-card preview on cream (theme on the band only) that expands in place; settings bar with Theme / Privacy / Category tabs opening an attached menu panel; ‹ Edit + Publish at the bottom. No error box. (Desktop **[waits on Q9]**.) |
| Preview | The Finalize card itself: "This is how your Stack looks in feeds"; See all N picks / Show less in place. |
| Publish | Full-width black **Publish** beside ‹ Edit in the bottom bar. Faded while a content rule fails; tapping shows the first problem. |
| Editing after publication | Same two steps as creating; the only action is **Publish** (see A8b). |

### A10. Build handoff › **Reusable components** (line ~787)

Replace the **Editor parts** list with: EditorItem (selected card), FormatToolbar, TagsTray, LinkSheet/LinkPopover, LocationSheet, DragReorder, SectionStepButtons, FeedCardPreview, FinalizeSettingsBar + MenuPanel (ThemePicker, PrivacyPicker, CategoryPicker), PublishBar. (No ShareUpdateSheet.)

### A11. Build handoff › **Worked example**

- Step 1 (line ~804): replace "Title: … (24/60), Enter. Description: … (74/160), Next." with "Build opens with the caret in the title. She types "Late-Night Tacos in CDMX" (24/60), presses return, types the description (74/160), presses return."
- Step 2: "Enter adds item 2" stays true (it's the last item). Add after the Section sentence: "She taps Location and saves "Mexico City"; a 📍 chip appears under the description."
- Step 3 (line ~808): replace with "**3. Reorder on the phone.** She presses and holds Taquería Orinoco, drags it above El Vilsito and lets go. Numbers renumber 01–03 across sections; the ids don't change."
- Step 5 (line ~812): replace with "**5. Finalize.** The preview shows the feed card with 🌮 on `oklch(84% 0.12 40)` on its band only; she keeps it. Privacy: Public (default). She opens Category and picks Food & Drink and Travel & Places. The card shows Roma & Condesa (01, 02) and Centro (03)."
- Step 6 (line ~814): replace the red-box sentence with "On Finalize, Publish is faded; tapping it shows "Description is 12 over 160 characters." She taps ‹ Edit, trims it, and Publish is ready."
- Step 11 (line ~824): replace "Renata opens her Stack › Public ▾ › Edit stack. The editor opens at Build" with "Renata opens Manage stacks › Edit stack. Build opens"; "moves El Vilsito to the top with Reorder" → "drags El Vilsito to the top"; append "She taps Finalize, keeps the theme, and taps Publish; the Published screen shows." Delete the **Save and share update** bullet. In the next bullet replace "The Stack goes back to the top of followers' feeds with … Toast: \"Update shared to the feed\"." with "It keeps its place in feeds and on her profile."

### A12. **Screen-by-screen coverage** (lines ~931–933)

| Row | Replace with |
| --- | --- |
| Create: Title, Description | Create: Start (title and description on Build) |
| Create: Build editor (… Edit reorder/delete, Undo) | Create: Build editor (selected card, toolbar with Location, Tags tray, link sheet, Location sheet, drag reorder, section ↑↓, return/backspace rules) |
| Create: Finalize (Arrange, Preview, theme, place and city, …) | Create: Finalize (feed-card preview expanding in place, Theme / Privacy / Category menu, ‹ Edit + Publish) |
| Edit mode: Save changes, Share update and note sheet | Edit mode: same Build → Finalize → Publish as creating |

---

## B. `docs/user-flows/create-stack.md`

Replace steps 2–6 with:

> 2. **Build:** Create opens here with the caret in the title (60). The description (160) is optional. Add numbered or bulleted picks and up to five sections (title up to 40); up to 15 picks. Each pick has a heading (80), optional subheading (100), up to three tags (20 each) and links as in the spec. Return moves to the next existing pick, adds one only at the end of a section, and closes a blank pick; Backspace removes blank picks and section headings. Press and hold to drag picks and sections; a selected section heading has ↑ ↓. **Location** sets an optional city for the whole Stack.
> 3. **Finalize:** a feed-card preview that expands in place, and a Theme / Privacy (Public by default) / Category (optional, up to 2) menu. The theme shows on the card's band only.
> 4. **Publish:** requires a title, at least one pick, every section titled with at least one pick, and valid fields and limits. The server enforces the same rules. Problems show on Build; Publish is faded and explains the first one. On success show the Published screen. Publish creates one Stack and consumes its draft.

In the paragraph after the steps, add: "The editor has no Edit menu or delete buttons; see the spec's typing keys." Drafts and failures: unchanged.

## C. `docs/user-flows/edit-stack.md` (decided Nov 29)

- First bullet: replace "The existing content opens at **Build** with the same tools and limits as creation." with "Editing mirrors creation: the existing content opens at **Build**, then **Finalize** (theme, privacy, categories), then **Publish**."
- Replace the **Save changes** and **Share update** bullets with: "- **Publish** validates like creation and replaces the live Stack. The next load of the existing shared link shows the new content, and the Stack keeps its feed position. It ends on the Published screen (Share your Stack, Start another stack, Done). There is no Share update."
- Last bullet: "cannot save changes" → "cannot publish changes".

## D. `docs/user-flows/stack-visibility.md` (line ~17)

Delete the sentences "To actively promote it again, use **Share update**. The seven-day cooldown belongs to the Stack and survives visibility changes."

## E. `docs/create-flow-checklist.md`

Add a new section at the end of the built sections, **"## Create flow redesign (agreed Nov 29)"**, with one unchecked item per task T1–T14 in `06-TASKS.md`. Mark these existing items superseded (strike through and add "superseded Nov 29"), but don't delete them, so the history stays:

- line ~41 "Editing a published Stack: the buttons read **Save** and **Save and share update**."
- line ~78 "Editing a published Stack follows the same steps as creating: … with Back, **Save** and **Save and share update** …" (replace with the A8 wording)
- line ~79: drop "and can't be shared as an update"
- any item about the Arrange / Order / Preview toggle, the place question, or the "Fix N things" box
