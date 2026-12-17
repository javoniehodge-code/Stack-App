# The Stack share image: how to reproduce it

All sizes below are in **points on a 405 × 720 page** (9:16). The pictures are exported at 2× (810 × 1440). The saved file is **1080 × 1920**: draw at a scale of **1080 / 405 = 2.6667**. Every number below gets multiplied by that scale on the canvas. Round only at the end.

Relevant files: `web/src/components/ShareImages.ts` (the canvas drawing), `ShareCard.tsx`, `Share.tsx`, `web/src/lib/format.ts`.

## Pictures

| File | What it shows |
|---|---|
| `01-nfl-one-page` | A dated Stack with two day sections, fits on one page. |
| `02-art-page-1` | A Stack with two named sections, notes, links and tags: page 1 of 2. |
| `03-art-page-2` | Its page 2: "continued" header, the split section, then the message. |
| `04-europe-one-page` | A Stack with no sections, short picks: ends early. |

## Fonts

- **DM Sans** for all text (400, 600, 700).
- The app's **mono** font (IBM Plex Mono) for pick numbers only.
- Load both before drawing; wait for `document.fonts.ready`, or text measures wrong.

## Colours

| Role | White | Black |
|---|---|---|
| Page | `#ffffff` | `#0f0d13` |
| Text | `#1b1626` | `#f4f1fa` |
| Muted (kicker, section labels, time ago, page number) | `#6e6680` | `#a9a3b8` |
| Secondary (description, notes, tag text) | `#3f3a4a` | `#d6d1e2` |
| Divider | `rgba(27,22,38,.09)` | `rgba(255,255,255,.09)` |
| Tag fill | `rgba(27,22,38,.05)` | `rgba(255,255,255,.08)` |
| Link | `#1a73e8` | `#6aa9ff` |
| Time / date line | `#e0257f` | `#ff7ab5` |
| Pick numbers | the Stack colour darkened (OKLCH lightness ≈ 50%) | the Stack colour as is |
| Text on the Stack colour (avatar initials, message) | `#17131f` | `#17131f` |

The **Stack colour** fills: the top strip, the emoji tile, the creator's avatar and the message pill. White or black follows the person's look.

## Layout, top to bottom

Page padding: **16 top, 20 left and right, 16 bottom** (below the strip).

1. **Strip:** full width, **6** tall, Stack colour, at the very top (outside the padding).
2. **Top row:** emoji tile **30 × 30**, corner radius **10**, emoji **16**; gap **8**; kicker `CATEGORY · N PICKS`, **10 / 700**, letter spacing **+0.08em**, uppercase, muted.
3. **Title:** **25 / 700**, letter spacing **−0.02em**, line height **1.12**, **10** below the top row. Wraps; no highlight.
4. **Description** (if any): **13 / 400**, secondary, line height **1.38**, **6** below the title.
5. **Creator row:** **9** below. Avatar circle **20**, Stack colour, initials **7.5 / 700**; gap **7**; name **12 / 600** in text colour; then `· 3d` in **12 / 400** muted. For a dated Stack, show the date range instead of the time ago (`· Dec 13 – 14`).
6. **Divider:** 1 high, full content width, **12** above and **2** below.
7. **Sections and picks** (below).
8. **Footer** (below).

### Section labels

- **10 / 700**, letter spacing **+0.08em**, uppercase, muted.
- For a dated section, the date sits on the right of the same line (`DEC 13`), **10 / 700**, **+0.04em**, muted.
- The **first** section label is **10** below the divider; **every later section label is 22 above** (one line of space between sections).
- A Stack with no sections has no labels; picks start **10** below the divider.
- A section split across pages repeats its label on the next page with "(continued)": `FREE PRACTICE (CONTINUED)`.

### A pick

- **9** above each pick (except right after a section label, where it's also 9).
- Two columns: the **number** column, **15** wide, then a **9** gap, then the content.
- **Number:** two digits (`01`), mono, **10.5 / 600**, pick-number colour, nudged **2.5** down to line up with the name.
- **Name:** **14 / 700**, line height **1.25**, text colour.
- **Time** (dated picks): **11.5 / 700**, time colour, **1** below the name. Under a day section, show **only the time** (`1:00 PM`); the date is in the section label.
- **Note:** **12.5 / 400**, secondary, line height **1.36**, **1** below. Links inside notes stay where they are in the sentence.
- **Links:** link colour, **600**, underlined (offset 2), followed by ` ↗`. A link never breaks across lines; if it doesn't fit, the whole link moves to the next line. A link with no note sits on its own line under the name.
- **Tags:** on **their own row**, **5** below the note or link. Each tag is a pill: **10 / 600**, secondary text on tag fill, padding **2 × 7**, fully round, **4** apart. Tags wrap to more rows if needed.
- **No** save icons, bookmarks, boxes, borders or dividers between picks. No strikethrough.

### Footer

- **Last page:** the message pill sits **26 below the last pick** (not pinned to the bottom), centred: **34** tall, padding **0 × 15**, fully round, Stack-colour fill, **12 / 700** text `#17131f`: "Make your own Stack at **stack.app**", with "stack.app" underlined. The page number sits at the right end of the same row.
- **Every other page:** no message. Only the page number, bottom-right, at the bottom padding.
- **Page number:** `1 / 2`, **10.5 / 700**, muted. Shown on every page, including `1 / 1`.

### Page 2 onward

- Same strip.
- Instead of the full header: the emoji tile (**30**) with the title on one line (**13 / 700**, ends in "…" if too long) and "continued" under it (**11 / 600**, muted), gap **8**. Then the divider, as on page 1.
- No description, no creator row.

## Page rules

1. **Never break a pick across pages.**
2. **Fill a page before starting the next:** add picks in order while the next one still fits above the footer area. A page must not end with room for another pick.
3. **Don't leave a section label alone at the bottom:** if a label fits but its first pick doesn't, move the label to the next page too.
4. **Last page:** after the last pick, the message needs 26 + 34. If it doesn't fit, move the last pick to a new page so the message can follow it.
5. **Empty space after the end of a Stack is fine.** Don't stretch spacing or enlarge text to fill it.
6. **Text size is fixed.** Never scale text up or down to make things fit.

The simplest reliable way: lay out each pick once at full width to get its height, then place them in order with these rules. Draw with the same measurements.

## The sports icon

If the theme emoji is `⚾🏈🏀`, draw the three at **half the emoji size** inside the tile: ⚾ top-left, 🏈 top-right, 🏀 bottom-centre (see the explore pack, section 4).

## Check before calling it done

Generate these four Stacks and compare them with the pictures side by side at the same size: the NFL Week 14 Stack, the 6 art resources Stack, the Europe hotel Stack, and one long Stack (15 picks with notes and tags). Title size, side margins, the 22 gap between sections, tags on their own row, the message position on the last page, and the page numbers should all match.
