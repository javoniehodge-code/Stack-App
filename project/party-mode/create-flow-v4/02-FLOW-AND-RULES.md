# 02 · The updated create flow, screen by screen, and its rules

Screenshot numbers (`#05`) refer to `screenshots/NN-*.png`. **Agreed** means decided in design review. **Unchanged** means keep the repo spec's existing behaviour. **Open** means see `05-OPEN-QUESTIONS.md`; don't invent an answer.

---

## 0. Entry points (unchanged)

Create (+) in the nav bar; "Answer with a stack" on an ask; opening a draft from Profile › Drafts or Manage stacks › Drafts; Remix. Signed-out users get the sign-in modal first, then land on **Build** (previously "step 1"). How Remix and Answer-with-a-stack prefill the new start screen is **Open (Q7)**.

## 1. Build (step 1 of 2)

### 1.1 Start state (#01)

- Create opens directly on Build. There is **no Title screen and no Description screen**.
- The caret is in the **title** field (placeholder "Name your Stack", 60 characters, one line).
- Below it is the **description** field (placeholder "Add a description (optional)", 160 characters, live counter from 80%).
- Below that is **one empty numbered item, already selected** (white card, see 1.3), with its toolbar under it.
- Header: **× Exit** (left), save status (centre: "New draft" until the first character, then "Saving…" / "Saved just now"), **Save draft** (right). Progress: two segments, label `1/2 · Build`.
- Bottom bar: **Finalize** (black, full width). Disabled (grey) until at least one item has text.

### 1.2 Keyboard flow (Agreed, Apple Notes style)

| Where the caret is | Key | Result |
| --- | --- | --- |
| Title | Enter | Caret to description (#02) |
| Description | Enter | Caret to the selected item, or the first item. If there are no items, add one |
| Item heading with text | Enter | Caret to **that item's subheading** (decided Nov 29) |
| Subheading, another item below it **in the same section** | Enter | Caret to the **end of that existing item's heading**. No new item is inserted |
| Subheading, **last item of its section** | Enter | New empty item of the same format after it, selected (#04) |
| Blank item heading | Enter | **Closes the item**: it is removed, nothing is selected, keyboard down (#05) |
| Section heading | Enter | If the section has items: caret to its first item (#13). If it's empty: add one item |
| Blank item heading | Backspace | Remove the item. Caret to the end of the item above, **in its subheading if it has one**, otherwise its heading. If it was the first item, caret to the description |
| Blank subheading (caret at start) | Backspace | Caret to the end of the same item's heading |
| Blank section heading | Backspace | Remove the heading. Its items join the section above. If it was the first section, the items stay as ungrouped items. Caret to the end of the previous item (or the description) |
| Any focused item or section | Alt+↑ / Alt+↓ | Move it one position (desktop/keyboard) |

- **Tap or click away from a blank item** (page background, title, description) removes it. Tapping that item's own toolbar, tags tray or link/location sheet does **not**. Tapping another item selects it, and the blank one is pruned then.
- **Done** on an item card or a selected section **closes it**: deselect, keyboard down. It never adds an item. A blank item closed with Done is removed.
- To delete an item that has text: clear it, then press Backspace once more. There is **no trash button and no Edit menu** (see Q3 about Undo).
- Phone keyboards: the return key must trigger the same rules even when the keyboard doesn't report `key === "Enter"`. Handle the input event's `insertParagraph` / `insertLineBreak`. Line breaks are never stored. Pasted or typed line breaks become spaces (unchanged rule).

### 1.3 Selected item card (#03)

- The selected item sits in a **white card**: 2px ink border, 16px radius, 4px 4px 0 ink offset shadow, no tint. Inner padding 10px 12px 8px. It extends 12px past the row on each side.
- Contents: number or bullet, heading field (focus ring pink), subheading field ("Add a short reason or useful context (optional)"), link chip and tag chips if any, then **Done** (pink text, right-aligned). **The card ends right below Done.**
- The **toolbar** sits directly under the card, outside it (#03). Any open **tags tray** (#06) or link editor also sits under the card. Neither is ever inside the card.
- Unselected items have no border or fill. Tap one to select it.

### 1.4 Toolbar (#03)

Order: **Section, Numbered, Bulleted, Link, Tags, Location**, then a chevron that hides the toolbar. Tags is disabled until an item is selected. Under a selected section heading the toolbar shows Section, Numbered, Bulleted, Link (disabled) and Location; Tags is hidden (#12). Section, Numbered, Bulleted, Link and Tags behave as before (unchanged). **Links (decided Nov 29): up to 2 per item**, each its own chip, plus auto-links from full web addresses typed in a heading or subheading, exactly as the repo spec says. The prototype only draws one link; follow the repo.

### 1.5 Location (Agreed) (#07–#09)

- **Location** opens a bottom sheet: title "Where is this Stack?", the help line, a single field (📍, placeholder "City, e.g. Mexico City", up to 80 characters), then **Cancel** and **Save**. When a city is already set, **Remove** is also offered.
- When the title or emoji looks like a place and no city is set, the hint reads "Looks like a place Stack. Adding a city is optional but helps people find it." followed by the link **It's not about a place**. That link clears the city, marks the Stack "not a place", closes the sheet and toasts "Marked as not about a place".
- Save (or Enter) stores the trimmed city, closes the sheet and toasts "Location set to {city}". The Location toolbar button turns **filled (ink background, light icon)**. A **📍 {city} chip** appears under the description. Tapping the chip reopens the sheet.
- Location is **for the whole Stack**, not per item. It is optional and never blocks publishing.
- Data mapping (Proposed): saving a city sets `city` and `is_place = true`; "It's not about a place" sets `city = ''`, `is_place = false`; Remove clears `city` only. Whether `is_place` is still needed is **Open (Q5)**.

### 1.6 Reorder by drag (Agreed) (#10–#11)

- **Press and hold** an item row or a section heading for about **0.3 s** (a light haptic where supported), then drag vertically. The dragged row lifts (white card, shadow) and a **pink 3px outline** marks where it will land. Release to drop.
- Items can move within or across sections, or to the end. A section moves with all its items. Moving more than 8px before the hold completes cancels the drag, so normal scrolling still works. The list auto-scrolls near the top or bottom edge.
- The drop never starts a tap. The row you dropped is not selected by the release.
- Numbers renumber across the whole Stack (01, 02…). Item ids never change.

### 1.7 Section heading arrows (Agreed) (#12)

When a section heading is selected, two 32px square buttons (2px ink border, ↑ and ↓) show at its right **instead of a trash icon**. Items have no arrows.

- **↑**: if the section above has a heading, the two sections **swap whole**. If only ungrouped items are above, the heading moves **up past one item**, and that item joins this section.
- **↓**: if there is a section below, they **swap whole**. If this is the last section, the heading moves **down past its first item**, and that item leaves the section.
- A button fades (30% opacity) only when nothing can move: ↑ at the very top, or ↓ on a last section with no items.

### 1.8 Limits and validation on Build (unchanged)

Title 60, description 160, section title 40, 5 sections, 15 items, heading 80, subheading 100, 3 tags per item (20 characters each), links per the repo spec. Counters appear at 80% of a limit. Past the limit they turn red and read e.g. "62/60 · 2 over. Shorten it to publish." (#23). Text is never cut off while typing.

## 2. Finalize (step 2 of 2)

Tap **Finalize** on Build. Empty items are pruned; nothing else changes.

### 2.1 Layout (#14)

- Top: only the step label `2/2 · Finalize` (pill). No buttons at the top.
- **Preview card**: the Stack shown as its **feed card**, 16px from each screen edge. Top theme band (68px, theme colour plus faint emoji wallpaper) with a "{emoji} N picks" badge and a "Just now" pill. Then the author row, title, description, 📍 city chip, sections and items (number, heading, subheading, link chip, tags), the first **3 items**, a **See all N picks ↓** button if there are more, and the action row (line icons: heart, bookmark, comment; "Share ↗"). Caption under the card: "This is how your Stack looks in feeds".
- **Settings bar**: one white bar (2px ink border, 20px radius, 4px ink offset shadow) split into three equal tabs: **THEME ▴** "🌮 Gold" · **PRIVACY ▴** "🌐 Public" · **CATEGORY ▴** "None" / "Food +1".
- **Bottom bar** (same height and position as Build's Finalize bar): outlined **‹ Edit** pill, then full-width black **Publish**.

### 2.2 Expand in place (#15)

**See all N picks ↓** makes the **same card** taller to show every item. There is no new screen and no navigation. The button becomes **Show less ↑**. The page scrolls normally while the settings bar stays pinned (see 03).

### 2.3 Settings menu (Agreed) (#16–#22)

- Tapping a tab turns it **yellow** and flips its caret to ▾. A **menu panel rises out of the bar** over the lower part of the card. The panel and bar share one border, so they read as one piece: the bar's top corners square off while the panel is open.
- Animation: reveal bottom-up (about 300 ms, ease-out) with the content sliding up 14px. Switching tabs while open swaps the content in place with a short sideways slide (about 220 ms). With Reduce Motion, there are no animations.
- A light ink scrim (14%) dims the card while a panel is open. The theme band stays visible, so theme changes can be seen.
- Close with **Done** (in the panel header), by tapping the active tab again, by tapping the dimmed card, or with Escape. Closing reverses the animation.
- **Theme panel** (#17, #18): two rows that scroll sideways. Row 1 is 6 colour circles (36px). Row 2 is 12 emoji tiles (42×40). Defaults are suggested from the title. A change shows on the card's band and badge **immediately**; nothing else on the screen changes colour.
- **Privacy panel** (#19): Public (default), Unlisted, Private, each with its one-line description (unchanged copy). Single choice.
- **Category panel** (#20, #21): "Optional · up to 2", then the 12 platform categories as **text-only pills** (34px, no icons) in two sideways-scrolling rows. Tap to toggle. With 2 picked the rest dim, and tapping a dimmed one toasts "Pick up to 2 categories. Remove one first." The tab value shows the first category's first word plus "+1", or "None". A selected pill fills with **the category's own colour** (as on its Explore card) with an ink outline; unselected pills are cream with a light outline (decided Nov 29, Q4 = B).

### 2.4 Publish (#24, #25, #26, #29)

1. **Content-rule problems** (over-limit text, a titled section with no items, more than 15 items, and so on): Publish looks **faded** (40%). Tapping it shows a toast with the first problem, e.g. "Title is 2 over 60 characters." plus "(+N more)" (#24). There is no red box. The user taps **‹ Edit** and fixes the red counter on Build.
2. **No title**: the title sheet opens ("Name your Stack to publish", "Everything else stays as it is.", field, **Publish** disabled until text, **Not now**) (#25). Unchanged.
3. **Send.** On success, the Published screen (#26). On failure, the sheet "Couldn't publish · Your stack is safe as a draft. Check your connection and try again." with **Try again** and **Keep editing** (#29). Unchanged from repo Flow 2 › Loading and error states. A repeated tap must not publish twice (unchanged).
- Theme always has a value. Privacy defaults to Public. Category and location may be empty.

### 2.5 Published screen (decided Nov 29) (#26, #26b)

"Your Stack is live", "{title} · N/15 items", then three actions:

- **Share your Stack** (black): opens the share sheet (Flow 4) for this Stack.
- **Start another stack** (outlined): a fresh Build screen exactly like a new Create (#26b): caret in the title, one empty item selected, a new draft.
- **Done** (text): Profile › Stacks with the Stack at the top.

Publishing a draft deletes the draft. Publishing an **edit** ends on this same screen (#34).

## 3. Back and exit actions

| From | Action | Result |
| --- | --- | --- |
| Build | × Exit, no content | Leave, no draft (unchanged) |
| Build | × Exit, with content | Keep draft, go to Profile › Drafts, toast "Draft saved" (#27) (unchanged) |
| Build | Save draft | Unchanged (repo spec) |
| Build | Browser/OS back | Same as × Exit (Proposed, **Q8**) |
| Finalize | ‹ Edit | Back to Build, everything kept |
| Finalize | Browser/OS back | Same as ‹ Edit (Proposed, **Q8**) |
| Finalize, menu panel open | Back / Escape | Close the panel first (Proposed) |
| Any sheet (Location, Link, Title) | Cancel / Not now / swipe down / Escape | Close the sheet, nothing saved |
| Publish-failed sheet | Keep editing | Close the sheet, stay on Finalize |
| Published | Done | Profile › Stacks |
| Published | Start another stack | New Build screen (new draft) |

## 4. Saving, drafts, loading and recovery (unchanged, restated)

- Autosave to a server draft about 1 s after each change, from the first character. Status: "Saving…" → "Saved just now". On failure: red pill **"Not saved · Retry"** (#28). Edits stay on the device, tapping retries, and autosave retries by itself when the connection returns.
- Refresh, or reopening `/drafts/{id}`, restores the draft **at the step it reached** (now Build or Finalize).
- Show the browser leave warning only while a save is pending.
- Publishing failure and two-device conflict behave as in repo Flow 2 › *Loading and error states*.

## 5. Editing an existing Stack (decided Nov 29) (#30–#34)

Editing **mirrors creating**. There are no separate edit buttons.

1. Entry (unchanged): Manage stacks › row **Edit ▾** › **Edit stack**, the visibility pill's Stack settings sheet › **Edit stack**, or a saved edit draft from Drafts.
2. **Build** opens (#30) with the published title, description, sections, items, links, tags and location. Header: "Editing a published stack", status "No changes yet", then "Unsaved changes" (#31). Progress 1/2 · Build. Every Build rule in section 1 applies.
3. **Finalize** (#32, #33): the same preview and settings menu, starting from the Stack's current theme, privacy and categories. Bottom bar: ‹ Edit and **Publish**.
4. **Publish**: same checks as creating (title, at least one item, nothing over a limit). On success the live Stack is replaced on the same link (slug unchanged), `updatedAt` is set, and the **Published screen** shows (#34). The Stack **does not move** in feeds or on the profile. Only a change to the title, description or items marks it "Updated" (unchanged rule); theme, privacy, category or location changes alone don't.
5. Failures: the "Couldn't publish" sheet (Try again / Keep editing) and the two-device conflict dialog ("This stack changed on another device…", Replace with my version / Cancel and keep editing) appear **before** leaving Finalize. Nothing is lost.
6. Backing out (unchanged): Exit with no changes → Manage stacks. Exit with changes → edit draft "Unsaved edits to a published stack", toast "Changes saved as a draft". The live Stack is untouched until Publish.

**Removed:** Save, Save changes, Save and share update, Share update, the update-note sheet, the 7-day cooldown and its hints, and the "Updated: note" banner and feed resurfacing. Privacy can now be changed on Finalize as well as from the Stack settings sheet (Flow 2 › Change visibility, unchanged).

## 6. Required vs optional (summary)

| Field | Required to publish? | Default | Limit |
| --- | --- | --- | --- |
| Title | Yes (title sheet asks) | empty → "Untitled Stack" in preview | 60 |
| Description | No | empty | 160 |
| Items | At least 1 | one empty numbered item | 15 total |
| Section title | Yes, if a section exists | — | 40, max 5 sections |
| Item heading | Yes, per item kept | — | 80 |
| Subheading | No | — | 100 |
| Tags | No | — | 3 per item, 20 each |
| Location (city) | No | empty | 80 |
| Theme | Always set | suggested from title | 12 emoji × 6 colours |
| Privacy | Always set | Public | — |
| Category | No | none | up to 2 of 12 |
