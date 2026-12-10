# Edit screen (create and edit a Stack): toolbar, sections, trash, Undo, reorder, Location (Dec 10 2026)

**Design reference:** Claude Design canvas › **Create Flow Screen Party** (opened from Stack App - Party Mode with ＋, or Edit on your own Stack). A copy of the file is in `design/`. Screenshots in `screenshots/` are a phone at 2×.

**Repo checked:** `origin/main` at **3a02109**.

**Main files:**
- `web/src/app/create/CreateScreen.tsx`:
  - `FORMATS`, the `toolbar` const, `pick()`, `prune()`;
  - `backspaceLine` / `backspaceHeading` / `caretAfterRemoval`;
  - `lastRemoval` / `undoRemoval`;
  - `startPress` / `beginDrag`, `moveHeading`;
  - the Location sheet, `FinTab`.
- `web/src/app/create/Create.module.css`: `.toolbar`, `.toolHide`, `.secArrows`, `.cityChip`.
- `web/src/components/StackCards.tsx`: the Finalize preview card with its `city`.

**Colours:** ink `oklch(22% 0.04 300)`, pink `oklch(55% 0.22 350)`, pink tint `oklch(95.5% 0.05 350)`, delete red `oklch(48% 0.16 30)`.

Applies to both creating a Stack and editing a published one (same editor).

---

## 1. Toolbar at the top, only while something is open

Screens: `01`, `02`, `10`, `13`.

- **Nothing open:** the top row is the usual **Exit · save status · Save draft**, and Finalize is at the bottom.
- **An item or a section heading open:** the toolbar **replaces the Exit / Save draft row**, above the title.
  - Nothing is docked at the bottom.
  - Remove the toolbar from inside or under the open pick, and remove Finalize while something is open, as today.
  - Reason: the space above the keyboard stays free for writing.
- **Look:**
  - 2px ink border, radius 18, a hard `3px 3px 0` ink shadow and a white background, so it reads clearly at the top;
  - labels 9px/700;
  - the active format is pink on the pink tint with a 1.5px pink inset ring, as today.
- **Order:** Section · **Numbered ⌄** (see 3) · **Reorder** · │ · Link · Tags (only when a pick is open) · **Undo** · │ · **Done**.
  - **Location is no longer in the toolbar** (see 8).
  - **Done** is pink text (12px/800) at the right end, after a divider. It replaces the ⌄ "Hide toolbar" button (`toolHide`, `toolsHidden`). It closes what's open: blur, nothing selected, blank picks pruned. Exit / Save draft come back.
- **It follows the top of what you can see:**
  - If the page itself scrolls, or the phone keyboard pushes the view, the bar stays at the top of the visible area, within the editor.
  - On mobile: position it against `window.visualViewport` (`offsetTop`), updating on `visualViewport` scroll/resize and window scroll. `position: sticky` alone isn't enough when iOS shifts the layout viewport.
  - In the design this is `_follow` in `componentDidMount`.
- **What closes it** (toolbar gone, Exit / Save draft back):
  - tapping the **title** or the **description**, even when the open pick is still empty;
  - tapping **empty space** in the editor (anything that isn't a pick, heading, field, button, menu or link);
  - **Done**.
- **Gotcha:** judge an empty-space tap by where the finger **went down** (`pointerdown` target), not where the click lands. Opening a heading swaps in the taller toolbar and shifts the page mid-tap. Judging by the click closed the heading right away — a real bug we hit (fixed in the design with `blankDown` / `blankTap`).

## 2. Undo

Screens: `03`, `04`, `08`.

- **Multi-step:** keep a short history (about 30 steps) of the draft from before each structural change. Today `lastRemoval` holds one removal; replace it.
  - Record: deleting a pick or a heading (trash or Backspace), adding a section, reordering or moving, switching list type, and converting the lines above.
  - Typing isn't part of it.
- **The button:**
  - With something to undo: **solid pink** (`oklch(55% 0.22 350)` background, white icon and label).
  - With nothing to undo: pink outline only, at 40% opacity, `aria-disabled`.
- **Toasts:** the existing ones ("Item deleted · Undo", "Switched 2 lines above to bullets · Undo") keep their own Undo, using the same history.

## 3. Numbered ⌄ replaces Numbered + Bulleted

Screen `05`.

- **One button** shows the current list type: "1·2 Numbered ⌄", or "• Bulleted ⌄" on a bulleted pick. It's highlighted when the open pick is a list.
- **Tapping it opens a menu** under it:
  - 2px ink border, radius 16, `4px 4px 0` shadow;
  - two rows, **Numbered** and **Bulleted**, each with its icon; the current one has the pink tint;
  - `role="menu"` / `menuitemradio`.
- **Choosing a row** does what the old buttons did (`pick('num')` / `pick('bullet')`, including converting the lines above) and closes the menu.

## 4. Reorder mode

Screen `08`.

- The **Reorder** button (⇅) closes what's open and switches the whole form to reorder mode.
  - Every pick and every section heading becomes a row with **↑ ↓** on the right. An arrow is faded where it can't move.
  - Nothing can be typed.
  - Drag still works.
- **Bottom bar** in place of Finalize: "Use the arrows to move items and sections." · a round pink-outline **Undo** · a dark **Done** pill. Done goes back to editing.
- **Moves:**
  - Picks move one place, across section boundaries.
  - Headings move as `moveHeading` does today, past one pick at a time.

## 5. Sections behave like picks

Screens: `03`, `04`, `09a`, `09b`, `10`.

- **New Stack starts with:** title (focused), description, and **one numbered pick** shown as the empty row "Empty line — tap to write". No starter section heading.
- **Blank sections disappear like blank picks:**
  - A heading you added but never typed in, with no picks under it, is pruned when you move on — same moment as blank picks (`prune`).
  - The heading that's currently open is never pruned.
  - Never remove the last remaining section.
- **Backspace on an empty pick goes to whatever is directly above:**
  - the pick above; or
  - if the pick is the first under a heading, **that heading** (caret at the end of its text);
  - only with nothing above at all, the description.
  - Today `caretAfterRemoval` skips headings and jumps to the description — that's the reported bug. The design's version is `_backspaceLine`.
  - Backspace on an empty heading keeps today's behaviour: the heading goes, and its picks join the section above.
- **The Section button depends on where the cursor is in the open pick's name:**
  - **at the very start** (and the name has text): the new empty heading goes **above** that pick. The pick and the rest of its section move under the new heading. Screen `03`.
  - **anywhere else:** the heading goes **below** it, as today. Screen `04`.

## 6. Trash cans (no more move arrows on headings)

Screens: `02`, `03`.

- **Open pick:**
  - A 30×30 trash button at the **top right inside the pick's box** (8px in from the top and right), red stroke, `aria-label="Delete item"`.
  - It deletes the pick and records an Undo step.
  - If that was the last pick anywhere, a fresh empty numbered pick appears and opens.
- **Open section heading:**
  - It's now a **bubble like the open pick**: white, 2px ink border, radius 16, `4px 4px 0` ink shadow, padding 6px 12px 8px, with the same -12px side bleed.
  - **Remove the ↑ ↓ heading arrows** (`secArrows`).
  - The trash sits **inside the bubble at the top right**, 8px in, in the same place as on picks. Keep 38px clear on the right of the heading text.
  - It deletes **the heading only**: its picks join the section above (or become ungrouped if it was first). It records an Undo step.
  - Done stays at the bottom right of the bubble.

## 7. Moving an open pick

Screens: `02`, `14`.

- **Press and hold the white space of the open pick's box** (not its text fields, trash, Done or link chips) for 0.3 s, then drag. Same gesture and visuals as closed rows and headings (`startPress` / `beginDrag`). With a mouse, don't let the hold start a text selection.
- **A small grip** shows this:
  - six 4px dots (3×2), `oklch(70% 0.02 300)`, centred on the top edge of the open box, 3px down;
  - the box's top padding goes from 10 to 18px so the grip doesn't crowd the name;
  - title "Press and hold to move".

## 8. Tags panel

Screens: `06`, `07`.

- **First line:** "🏷️ Tags for '{pick name}'". It's cut with … after about 28 characters, or reads "this item" when the pick has no name. Then the existing "Pick up to 3 tags · 0/3".
- **It opens short:**
  - about 230px tall, showing roughly the first two groups (Highlight, Price);
  - a full-width **More tags ⌄** pill sits at the bottom over a fade.
  - Tapping it grows the panel to about `min(420px, 60vh)`, scrolling inside.
  - Opening Tags again starts short.
- It drops down from the top toolbar, over the page.

## 9. Location moves to Finalize, and to the bottom of the Stack

Screens: `11`, `12`.

- **Build:**
  - Remove the Location button from the toolbar.
  - Remove the 📍 city chip under the description (`cityChip`).
  - The Location sheet isn't opened from Build any more.
- **Finalize:** a **4th tab, Location**, after Theme · Privacy · Category.
  - Add `location` to `FinTab`.
  - The tab's value is the city, or "None".
  - Its panel: the title "Location", a note "Optional · where this Stack is about, like a city or neighbourhood", and a 46px field with a pin icon and placeholder "e.g. Mexico City" (80 max).
  - With 4 tabs the labels must fit:
    - tab labels 10px/800 with letter-spacing 0.03em, `nowrap`;
    - `min-width: 0` on each tab;
    - padding 5px 4px;
    - the **last** tab, not the 3rd, gets the rounded bottom-right corner (today it's hard-coded to the 3rd, which is what made it look cut off).
- **Finalize preview card** (`StackCards.tsx`, the `city` row):
  - Move the city from under the title and description to **the very bottom of the Stack**, after the last pick and above the action row.
  - Use the same idea as `ThemedStack`'s bottom row: "📍 Mexico City", 12.5px/700 muted. **Keep the red 📍.**
  - The published Stack page already shows the city at the bottom with the date and category. Leave that as it is.

## Checks

- E-1: New Stack: title focused, Exit / Save draft at the top, one "Empty line — tap to write" row, no section heading, no toolbar.
- E-2: Open a pick → the toolbar replaces Exit / Save draft. Tap the title, the description or empty space → it goes away, also when the open pick is empty.
- E-3: With nothing open, tap a section heading → it opens with the toolbar and stays open. (This regressed once: judge the tap by `pointerdown`.)
- E-4: Heading "Shibuya" with an empty first pick under it → Backspace in that pick → the pick goes and the caret is at the end of "Shibuya".
- E-5: A pick named "Fuunji": cursor at the start → Section → a new heading above Fuunji. Cursor at the end → Section → a new heading below it.
- E-6: Add a heading, type nothing, tap a pick → the blank heading disappears.
- E-7: Trash on a heading → it's removed, its picks join the section above, and Undo brings it back. Trash on the last pick → a fresh empty pick appears.
- E-8: Undo is solid pink after any delete or new section, faded with nothing to undo, and steps back more than once.
- E-9: Numbered ⌄ opens Numbered / Bulleted; choosing Bulleted turns the pick (and the list above it) to bullets.
- E-10: Reorder: arrows only, no typing; Done returns to editing.
- E-11: Hold the white space of the open pick 0.3 s and drag it → it moves. Text selection doesn't start.
- E-12: Tags shows "Tags for '{name}'", starts short, and More tags expands it.
- E-13: Finalize has 4 tabs that fit at 375px wide, and "LOCATION" isn't cut. The preview shows "📍 {city}" at the bottom of the card.
- E-14: On a phone with the keyboard open and the page scrolled, the toolbar stays at the top of the visible area.
