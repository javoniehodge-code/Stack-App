# Bucket tools: how it works

Written against `main` at `984bcb8`. Buckets live in `20261213000000_buckets.sql`, `web/src/lib/buckets.ts`, `web/src/app/[handle]/buckets/[slug]/BucketScreen.tsx`, `web/src/components/Buckets.module.css`, `BucketTiles.tsx`, `BucketEditor.tsx`, `StackBuckets.tsx`. Re-check these on current `main` before starting.

## What changes, in one paragraph

Today, tapping an item in a bucket opens the Stack it came from. That goes away. Tapping an item now opens a small sheet about that item, and the source Stack is one tap further, inside that sheet. The bucket gets a bottom bar (Reorder, Select, Add), swipe actions on items, a ⋯ menu, and a per-bucket switch that shows or hides each item's source Stack. A pick can now be in **several buckets at once** (section 11).

## Who sees what

Everything in this pack is **for the bucket's owner only**. Buckets can be Public or Invite Only, so other people can open them. A visitor sees the list with no bar, no swipe, no selection and no ⋯ menu items except Share. A visitor tapping an item gets the item sheet with the From card only (no Mark done, Edit, Move, Delete). Enforce this on the server as well: every write already goes through owner-checked functions; keep it that way.

**Unsorted** (the bucket with no id) gets the bar, select, swipe and item sheet, but its ⋯ menu has only "Show where picks came from". It can't be renamed, deleted or shared.

## Pictures

| # | File | What it shows |
|---|---|---|
| 01 | `01-bucket-bar` | The open bucket with the new bar. Sources off. |
| 02 | `02-item-sheet` | After tapping an item. |
| 03 | `03-add` | Adding items with the keyboard up. |
| 04 | `04-select` | Select mode with two items selected. |
| 05 | `05-reorder` | Reorder mode, one item mid-drag. |
| 06 | `06-swipe` | An item swiped left, and the one-time swipe tip. |
| 07 | `07-menu` | The ⋯ menu. |
| 08 | `08-sources-on` | The same bucket with sources switched on. |

## 1 · The item row (01)

- Left: a round check. **Tap the check** to mark done or not done (`set_bucket_item_done`). Done items move to the Done section, struck through, check filled in the bucket's colour.
- Middle: heading, and the note on a second line if there is one.
- **Tap anywhere on the row except the check** to open the item sheet (section 2). This replaces opening the source Stack.
- When sources are on (section 8), the source Stack's tag shows under the note. Tapping the tag opens that Stack. That's the only other way to reach it.
- No chevron, no link icon, no source line when sources are off.
- Done section: "Done · N" with Hide / Show on the right, as today.

## 2 · Item sheet (02)

Opens from the bottom over a dimmed bucket.

- Heading (22px, 800) and the note below it.
- **From card:** the source Stack's emoji tile in its colour, "FROM" label, Stack title, and an **Open** button that goes to the Stack (`stack_path`).
  - Item state `removed`: the card says "No longer in Mexico City Bars" and Open still goes to the Stack.
  - Item state `unavailable`: the card says "This Stack isn't available any more" with no Open.
  - Items typed in the bucket (section 4) have no From card.
- **Four round actions:** Mark done (filled in the bucket's colour; reads "Not done" for done items), Edit, Move, Delete (red).
  - **Edit:** heading and note become editable in place in the sheet, with Save. Edits change **this person's copy only** (`bucket_items.copy`), never the Stack. Heading 1–200 characters.
  - **Move:** opens the bucket sheet from the save flow (plain-look pack screen 24), listing the other buckets; tapping one moves the item there (end of its To do) and closes both sheets with a toast "Moved to {bucket}". If the pick is already in that bucket, it is just removed from this one. Move only affects this bucket's copy; the pick stays in any other buckets it's in.
  - **Delete:** removes the item, closes the sheet, toast "Removed · Undo" (section 10).
- Swipe down or tap the dim to close.

## 3 · Bottom bar (01)

A floating bar at the bottom, replacing the old "Add item" button. **Three equal-width buttons:** Reorder (icon + label), Select (icon + label), ＋ Add (solid fill). It sits above the safe area like the Stack page action bar; leave room under the list so the last item scrolls clear of it.

The bar changes by mode:

| Mode | Bar |
|---|---|
| Normal | Reorder · Select · ＋ Add |
| Select | Delete N · Move to… · Mark done (three equal widths; Delete red; Mark done solid) |
| Reorder | Done (one full-width button) |
| Adding | Hidden while the keyboard is up |

## 4 · Add (03)

- Tapping ＋ Add opens a new empty line **at the top of To do**, with an empty check on the left, a pink underline, and the keyboard up. Under it: "Return adds it and opens the next line".
- **Return** saves the line and opens another empty line under it, so several items can be typed in a row.
- Tapping away, or Return on an empty line, closes adding. An empty line is never saved.
- Typed items have a heading only (note can be added later with Edit), no source Stack, and never show a From card or source tag.
- **Needs a database change:** today every item must come from a Stack (`pick_id not null`, unique per owner and pick). See section 11.

## 5 · Select (04)

- Tapping Select changes the top of the screen to **Cancel · N selected · Select all** (the back and ⋯ buttons hide).
- Every check, in To do and Done, becomes a selection circle. Tapping a row toggles it. Selected: pink filled circle with a white tick, row tinted pink.
- Bar: **Delete N**, **Move to…**, **Mark done**. All three disabled (dimmed) until at least one item is selected. If everything selected is already done, Mark done reads **Not done**.
- Delete: removes all selected, leaves Select mode, toast "Removed N · Undo".
- Move to…: the bucket sheet as in section 2; moves all selected; toast "Moved N to {bucket}".
- Cancel, or finishing an action, leaves Select mode.

## 6 · Reorder (05)

- Tapping Reorder shows drag handles (six dots) on the right of each **To do** item. Done items don't move and show no handle.
- Press and drag anywhere on a row (not only the handle). The lifted row gets a card, shadow and a slight tilt; a dashed gap shows where it will drop.
- Bar: **Done**. The new order saves on each drop (`set_bucket_order`, which must receive the full list of the bucket's items, done items included, in their current order).
- Header gets "Drag to reorder" on the right of "To do · N".

## 7 · Swipe (06)

Outside Select and Reorder only.

- **Swipe left** on an item: reveals **Move** (grey) and **Delete** (red). A full swipe deletes. Toast with Undo.
- **Swipe right**: marks done (or not done, on a done item), with a check sliding in, in the bucket's colour.
- The first time someone opens a bucket after this ships, show a one-time tip above the bar: "Swipe right to mark done · Got it". Remember it per person (local is fine).
- Only one row open at a time; scrolling or tapping elsewhere closes it.

## 8 · The ⋯ menu (07)

The ⋯ button at the top right opens a sheet titled with the bucket's emoji tile and name. Rows, in order:

1. **Edit bucket** · "Name, emoji and colour" → the existing bucket editor (`BucketEditor`, `update_bucket`).
2. **Show where picks came from** · "The Stack name under each pick" · a switch. **Off by default.** Saved per bucket, on the server, so it follows the person across devices. Changing it updates the list behind the sheet straight away.
3. **Share** → the existing share for this bucket.
4. **Delete bucket** (red) → confirm "Delete {bucket}? Its N items will be removed. This can't be undone." Uses `delete_bucket`.

## 9 · Undo

Every delete (single, swipe, or Select) shows a toast for **5 seconds**: "Removed · Undo" or "Removed N · Undo". Undo puts the items back in the same place and state. Simplest way: hide them on screen, and only call `remove_bucket_items` when the toast ends or the screen closes. Make sure leaving the screen still deletes them.

## 10 · Things that must not change

- Saving from a Stack (the bookmark) still works as it does, or as the plain-look pack's save flow (18c) once built.
- Progress counts ("3 of 7 done", tile counts) update straight away after every action.
- Bucket pages for visitors look the same as today apart from the new item sheet.

## 11 · Database changes

All additive. Keep every write in owner-checked `security definer` functions as today.

1. **A pick in several buckets (owner decision, Dec 15).** Replace `bucket_items_pick_once` (unique owner + pick) with a unique index on `(owner_id, bucket_id, pick_id)` where `pick_id is not null`, treating null `bucket_id` (Unsorted) as its own bucket (e.g. `coalesce(bucket_id, '00000000-0000-0000-0000-000000000000')`). Change `add_bucket_picks` to **add** a copy to the target bucket and never move it from another bucket; a pick already in the target is "kept". Each bucket's copy has its own done state, position and edits. Anything that looks up "the" item for a pick (the bookmark's saved state, the save sheet's checks, `StackBuckets`) must now handle several: the bookmark shows saved if the pick is in at least one bucket, and the save sheet checks every bucket it's in; tapping a checked bucket removes it from that bucket only. Tile and progress counts count items per bucket as now. Migrate existing rows as they are (each is already in one bucket).
2. **Typed items:** make `bucket_items.pick_id` nullable and add `kind` (`pick` | `note`, default `pick`). The uniqueness rule above applies to picks only. New function `add_bucket_note(p_bucket uuid, p_heading text, p_after uuid default null)` that inserts at the top of To do (or after a given item for the Return-adds-next flow). `bucket_item_state` must return `ok` for notes.
3. **Edit an item's copy:** `update_bucket_item(p_item uuid, p_heading text, p_note text)`, owner only, edits `copy` only.
4. **Move items:** `move_bucket_items(p_items uuid[], p_bucket uuid)`, owner only, target bucket must be the owner's (or null for Unsorted), appended to the end of the target in the given order. A moved pick already in the target is removed from the source instead of duplicated.
5. **Sources switch:** `buckets.show_sources boolean not null default false`, set through `update_bucket` or a small `set_bucket_show_sources(p_id uuid, p_on boolean)`. Unsorted has no row; store its switch on the profile (`profiles.unsorted_show_sources`) or locally. Return the value from `bucket_page`.
6. Return `kind` from `bucket_page` so the screen knows which items are typed.

## Decided (Dec 15)

1. **A pick can be in several buckets.** See section 11, change 1.
2. **Typed items need the database change** in section 11, change 2. Approved.
3. **No "Turn into a Stack".** It's not in the menu and not built.
4. **Unsorted's sources switch** is stored on the profile (default; no objection).

## Tests

Following the Dec 1 testing defaults: this changes data and saving, so run the full set once after the phone check. Add e2e checks for:

- tapping a row opens the item sheet, not the Stack; Open in the sheet goes to the Stack;
- tapping the check marks done without opening the sheet;
- add three items with Return; empty line not saved; typed items have no From card;
- Select two, Move to another bucket; Select two, Delete, Undo restores; Delete without Undo removes after 5 seconds and after leaving the screen;
- Reorder saves after reload; done items stay below;
- swipe right marks done; swipe left Delete with Undo;
- sources switch off by default, on shows tags, survives reload, per bucket;
- save one pick to two buckets: it shows in both, the bookmark is filled, the save sheet checks both; marking it done in one leaves the other alone; removing it from one leaves the other;
- a visitor on a Public bucket sees no bar, no swipe, no menu items except Share, and the item sheet without actions; the write functions refuse a non-owner.
