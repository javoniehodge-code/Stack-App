# Stack page: how it works

Written against `main` at `984bcb8`. Re-check on current `main` first. Relevant files: `web/src/app/[handle]/[slug]/page.tsx` (`?choose=picks`), `StackReader.tsx`, `web/src/app/s/[id]/DetailScreen.tsx`, `web/src/components/StackView.tsx`, `ThemedStack.tsx` / `.module.css`, `StackBuckets.tsx` / `StackBuckets.module.css` (today's save menu, select mode and choose-bucket sheet), `BarIcons.tsx`, `ShareImages.ts`, `Share.tsx`.

## What changes, in one paragraph

The expanded Stack stops looking like a list of movable cards. Picks become plain rows with thin lines between them, like the signed-out page. The save button on every pick goes away. "Save all" becomes **Select**: pick as many as you like, choose one or more buckets, and the saved picks then show a bookmark in the bucket's colour. Swiping a pick gives a quick save. The share image matches the new page and its bottom message takes the Stack's colour.

## Pictures

| # | File | What it shows |
|---|---|---|
| 01 | `01-stack-page` | The Stack page: plain rows, no save buttons, Select in the bar. |
| 02 | `02-select` | Select mode with two picks selected. |
| 03 | `03-bucket-sheet` | Choosing buckets for the selected picks. |
| 04 | `04-saved` | After saving: bookmarks on the saved picks, and the toast. |
| 05 | `05-swipe-left` | A pick swiped left: Save to…. |
| 06 | `06-swipe-right` | A pick swiped right: save to the last-used bucket. |
| 07 | `07-share-image-one-page` | Share image, a Stack that fits on one page. |
| 08, 09 | `08-share-image-page-1`, `09-share-image-page-2` | Share image, a two-page Stack. |

## 1 · The page (01)

- Same header as today: emoji tile, category line, title, description, creator row with follow.
- **Picks are plain rows**, not boxes: no border or background around each pick and no rounded box around the list. A thin divider between picks; none after the last pick of a section. Section headings sit directly on the page. Match the signed-out page's list.
- Each row: number (mono), name, note, links (as today), tags, date line if dated.
- **No save button on any pick** until it's saved (section 5).
- Bottom bar: comment, like, save and repost counts as today, and on the right a **Select** button (the gradient button where "Save all" was) with a small check-circle icon.

## 2 · Select (02)

- Tapping **Select** enters select mode.
- The top of the page changes to **Cancel · N selected · Select all** (back, share and ⋯ hide). Under it, a compact header: category line and title.
- A round check appears **on the right** of every pick (where the save buttons were). Tapping **anywhere on a row** toggles it; links don't open in select mode. Selected rows get a soft pink tint and a filled pink check.
- Picks already saved can be selected too (to add them to more buckets).
- The bar becomes one full-width button: **Save N to bucket…**, dimmed and inactive at 0. **Select all** selects every pick; it then reads **Select none**.
- **Cancel** leaves select mode without saving.
- Reuse today's select mode in `StackBuckets.tsx`; it already ticks picks and opens the choose-bucket sheet. Its entry point changes from the per-pick menu ("Select more picks") to the Select button.

## 3 · Choosing buckets (03)

- A bottom sheet: **Save N picks**, "Pick one or more buckets".
- The person's buckets, most recently used first, each with emoji tile, name, "N left · N done" and a round check on the right (filled in the bucket's colour when ticked). Several can be ticked.
- **＋ New bucket** at the end: creates a bucket (name, emoji, colour as today) and ticks it.
- Main button: **Save to N buckets** ("Save to bucket" for one), inactive until one is ticked.
- Saving adds every selected pick to every ticked bucket. A pick already in a ticked bucket stays as it is.
- **Several buckets per pick** needs the database change in the bucket tools pack (section 11, change 1). If that pack isn't built yet, do that change here first.

## 4 · After saving (04)

- Select mode closes on its own.
- Each saved pick shows a **bookmark on the right, filled in the colour of the bucket it was saved to** (if it's in several, the most recent one).
- A toast: "Saved 2 to Italy summer" or "Saved 2 to Italy summer + 1 more", with **Undo** for 5 seconds.
- The bar's save count goes up as it does today.

## 5 · Saved picks later

- Tapping a saved pick's bookmark opens the same sheet for that one pick, titled with the pick's name, with **every bucket it's in already ticked**. Ticking adds, unticking removes, and the button reads **Done**. Unticking the last bucket removes the bookmark.
- Picks saved earlier (before this change, or from another device) show their bookmark when the page loads.

## 6 · Swipe (05, 06)

Outside select mode only.

- **Swipe left** on a pick: reveals a pink **Save to…** action. Tapping it, or a full swipe, opens the bucket sheet for that pick (section 5's sheet).
- **Swipe right**: saves the pick to the **last bucket this person saved to**, straight away. The revealed action shows that bucket's name in its colour. Toast: "Saved to Italy summer · Change" (Change opens the sheet for that pick). If they've never saved to a bucket, swipe right opens the sheet instead.
- Only one row open at a time; scrolling or tapping elsewhere closes it.
- One-time tip the first time someone opens a Stack after this ships: "Swipe left to pick buckets · Got it" (05), then on a later visit "Swipe right saves to your last bucket · Got it" (06). Remember per person.

## 7 · Who sees what

- **Signed in, someone else's Stack:** everything above.
- **Your own Stack:** the same (you can save your own picks to your buckets). Editing stays where it is today.
- **Signed out:** the signed-out page is unchanged. Its existing "Save these picks to your bucket list" keeps working: after sign-in it lands on this page in select mode (`?choose=picks`), with nothing selected.

## 8 · What goes away

- The save button on every pick.
- The per-pick menu (Add to bucket list / Change bucket, Select more picks, Remove from bucket list). Its jobs move to the bookmark sheet (section 5) and swipe (section 6).
- "Save all" in the bar (replaced by Select; Select all covers it).
- The 🪣 marker on added picks (replaced by the coloured bookmark).

## 9 · Share image (07–09)

Same image as the plain-look pack's row 9, with two changes: **no box around the picks** (plain rows, like the page) and the **bottom message in the Stack's colour**.

- Page 1: thin strip in the Stack's colour across the top; emoji tile with a soft glow in the Stack's colour; category line; title (28px, 700); description; creator row. Then picks as plain rows with dividers: number, name, note, links (blue), tags, date lines, section headings. **No save icons.**
- Page 2 onward: no creator; a small "continued" line with the emoji tile and title.
- **Pagination:** fill each page with as many picks as fit, then **balance**: if the last page has two or more fewer picks than the page before, move picks onto it until they're even (6 picks → 3 + 3, not 4 + 2). Then stretch the space between picks to fill each page (up to 26px above and below each, 34 on the last page). Type stays the same size on every page. A Stack that fits on one page grows its content up to 25% to fill it.
- **Footer:** page number bottom right on every page ("1 / 2"). On the **last page only**, centred: a pill **filled in the Stack's colour** with dark text (#17131f), "Make your own Stack at stack.app", with "stack.app" underlined.
- Font: DM Sans (the app's font after the font change). White or black follows the person's look.

## Tests

This changes saving, so run the full set once at the end (Dec 1 testing defaults). Add e2e checks for:

- no save buttons on an unsaved Stack; the bar shows Select;
- Select → tap two rows → "Save 2 to bucket…" → tick two buckets → Save: both picks are in both buckets, select mode closes, both picks show a bookmark in the right colour, the toast shows, Undo removes them;
- tapping a link in select mode toggles the row instead of opening the link;
- Select all / Select none; Cancel leaves nothing saved;
- tapping a saved bookmark shows its buckets ticked; unticking the last removes the bookmark;
- swipe left opens the sheet; swipe right saves to the last-used bucket; with no last-used bucket it opens the sheet;
- signed out, "Save these picks…" → sign in → lands in select mode;
- share image: 6 picks splits 3 + 3; the last page has the Stack-coloured message and earlier pages don't; no box around picks.
