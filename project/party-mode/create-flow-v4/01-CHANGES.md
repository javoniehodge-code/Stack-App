# 01 · What changed in the create flow

**Decisions of Nov 29 (supersede everything earlier):** editing a Stack mirrors creating (Build → Finalize → **Publish**), and Save changes / Share update are removed; links stay at **2 per item** (repo rule); the Published screen offers **Share your Stack, Start another stack, Done**; a selected category pill uses **the category's own colour**.

This compares the **previous flow** (the four-step flow in the repo's `docs/stack-spec.md` › *Flow 1*, as of `origin/main` 9815dff) with the **new agreed flow** (prototype: Claude Design canvas › `Create Flow Screen Party`, version 1795987351-ff8a).

Anything not listed here is unchanged. Keep building it exactly as the repo spec says. Examples: content limits, the tags tray, the link sheet (**2 links per item** and auto-links, agreed Nov 26, confirmed Nov 29; the prototype still draws one link, so follow the repo), autosave, drafts, the title sheet, and the server-side publish checks.

## At a glance

| Area | Before | Now |
| --- | --- | --- |
| Steps | 4: Title → Description → Build → Finalize. Progress 1 of 4. | 2: **Build → Finalize**. Progress label `1/2 · Build`, `2/2 · Finalize`. |
| Opening Create | Title screen with **Next** / **Skip**. | The Build screen directly. Caret in the title, one empty numbered item already selected below the description. |
| Selected item | Yellow-tinted box. Toolbar and tags tray inside or overlapping it. | White card: 2px ink border and 4px ink offset shadow, no tint. The card ends just under **Done**, and the toolbar and tray sit **outside, below** it. |
| Toolbar | Section, Numbered, Bulleted, Link, Tags. | Section, Numbered, Bulleted, Link, Tags, **Location**. |
| Place / city | "Is this about a place?" Yes/No + City on Finalize. | **Location** button in the Build toolbar sets one city for the whole Stack (sheet "Where is this Stack?"). A 📍 chip shows under the description. The Finalize question is removed. |
| Reorder | **Edit › Reorder** mode with ↑/↓ on every row, plus **Finalize › Arrange/Order**. | **Press-and-hold drag** for items and sections in Build. ↑/↓ buttons appear **only on a selected section heading**. Alt+↑/↓ on a keyboard. Edit › Reorder and Arrange/Order are removed. |
| Delete | **Edit › Delete** mode with Undo, and a trash icon on the selected item or section. | **Removed.** Items and sections are deleted with Backspace (Apple Notes style, see 02). An empty item also disappears when you tap away from it. No trash icons and no Edit menu. |
| Enter key | Enter on an item always inserted a new item after it. | Heading → Enter → **its subheading**. Subheading → Enter → **the next existing item**, or a new item only at the end of a section. Enter on a blank item **closes** it. Enter in a section heading goes to the section's first item. |
| Done on an item | Added a new item. | **Closes** the item (deselects, keyboard down). Never adds. |
| Finalize layout | One scrolling settings screen with an Arrange/Preview toggle, theme card, place + city, visibility, categories and a red "Fix N things" box. | A **feed-card preview** that expands in place, a **settings bar** with three tabs (Theme, Privacy, Category) that open a menu panel, and a **bottom bar** with ‹ Edit and Publish. |
| Theme on Finalize | Whole Preview screen themed. | Theme appears **only on the card's top band** (colour + emoji wallpaper) and the emoji in the picks badge. The page stays cream. |
| Theme picker | Grid of 12 emoji + 6 colours with hint text. | Two sideways-scrolling rows: colours, then emoji. |
| Category picker | Chip list on the Finalize card. | Text-only pills (no icons) in two sideways-scrolling rows inside the Category panel. Optional, up to 2. Selected pills fill with the category's own colour (Q4 = B). |
| Required to publish | Title, at least one pick, nothing over a limit (Nov 27). Categories and city optional. | **Same.** Theme, privacy, category and location never block. |
| Problems before publish | Red box "Fix N things before publishing" on Finalize. | **Removed.** Problems already show in red on Build. Publish looks faded, and tapping it shows a toast with the first problem ("+N more"). |
| Publish / back buttons | Publish in the Finalize bottom bar with Back. | Bottom bar in the **same place as Build's Finalize button**: outlined **‹ Edit** on the left, full-width black **Publish**. Nothing at the top except the step label. |
| Editing a published Stack | Build with **Save** and **Save and share update** (or, per the Nov 27 text, Finalize with Save changes / Share update). | **Same two steps as creating.** Edit stack opens Build. **Finalize** edits the theme, privacy and categories. The only action is **Publish**, which replaces the live Stack and ends on the same Published screen. |
| Share update | Public Stacks could resurface in followers' feeds once every 7 days, with an optional note and an "Updated: note" banner. | **Removed entirely.** Publishing an edit never moves the Stack in feeds or on the profile. |
| Published screen | Prototype showed Share your Stack + Exit. | **Share your Stack**, **Start another stack** (fresh Build, caret in the title), **Done** (Profile › Stacks). Same after an edit. |
| Feed card icons | Emoji ♡ 🔖 💬 (the bookmark rendered red). | Ink line icons (heart, bookmark, speech bubble). |

## Removed (do not build)

- Title step and Description step screens, and their **Next** / **Skip** buttons.
- The 4-segment progress bar wording "1 of 4".
- **Edit** button (top right of Build) and both of its modes: Reorder and Delete.
- Trash icon on the selected item and on the selected section heading.
- Up/down arrows on items (in Build and in Finalize › Arrange/Order).
- Finalize › **Arrange** / **Order** and the Arrange/Preview toggle.
- Finalize › "Is this about a place?" Yes/No question and its City field.
- Finalize › red "Fix N things before publishing" box.
- Full-screen themed Preview page (the theme wallpaper behind the whole screen).
- Emoji icons on category chips.
- Edit mode's **Save**, **Save changes**, **Save and share update** and **Share update** buttons, the update-note sheet (≤40), the 7-day share cooldown and its hints, the "Updated: note" banner on Stack pages and feed cards, and resurfacing an edited Stack to the top of feeds or the profile.
- "Exit" on the Published screen (replaced by Start another stack + Done).

## Replaced (old → new)

| Old | New |
| --- | --- |
| Title + Description steps | Title and description fields at the top of Build |
| Place question + City on Finalize | Location toolbar button + sheet + 📍 chip on Build |
| Edit › Reorder, Finalize › Order | Press-and-hold drag. Section ↑/↓ on a selected heading. Alt+↑/↓ |
| Edit › Delete, trash icons | Backspace on an empty item, subheading or section heading. Tap-away removes empty items |
| Arrange/Preview toggle + settings list | Feed-card preview + Theme/Privacy/Category menu |
| "Fix N things" box | Red counters on Build + faded Publish + toast on tap |
| Save / Save and share update (edit) | Finalize › Publish |

## Copy changes

| Where | Text |
| --- | --- |
| Title placeholder | Name your Stack |
| Description placeholder | Add a description (optional) |
| Location sheet title / help | Where is this Stack? / One city for the whole Stack. It shows under the title and helps people find it in search. |
| Location field placeholder | City, e.g. Mexico City |
| Location hint (only when the title or emoji looks like a place and no city is set) | Looks like a place Stack. Adding a city is optional but helps people find it. **It's not about a place** |
| Location toast | Location set to {city} / Marked as not about a place |
| Finalize caption | This is how your Stack looks in feeds |
| Expand / collapse | See all {N} picks ↓ / Show less ↑ |
| Menu titles | Theme / Who can see this / Category |
| Category help | Optional · up to 2 |
| Category tab when empty | None |
| Over-2 categories toast | Pick up to 2 categories. Remove one first. |
| Published screen buttons | Share your Stack / Start another stack / Done |
| Publish blocked toast | First problem, e.g. Title is 2 over 60 characters. (+ "(+N more)") |
