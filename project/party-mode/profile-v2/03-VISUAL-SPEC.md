# 03 · Visual spec: layout, scrolling, sizes

Screenshots are a 402 × 874 pt phone at 2× (`screenshots/`). Tokens are the repo's (`ink oklch(22% 0.04 300)`, `cream oklch(98% 0.02 95)`, `paper oklch(100% 0 0)`, `pink oklch(55% 0.22 350)`, `yellow oklch(92% 0.17 100)`). Fonts: Outfit (titles), Inter (UI), IBM Plex Mono (item numbers). Sizes are CSS px.

## Screenshot index

| # | File | Shows |
| --- | --- | --- |
| 01 | 01-stacks-grid-pinned-first | Owner profile: ⋯, header without buttons, tab bar with › arrow, 2-up tiles, pinned first |
| 01b | 01b-search-stacks | Search box (more than 6 Stacks), filtered to "tacos" |
| 01c | 01c-keyboard-focus-more | Keyboard focus on a tile: pink ring and the ⋯ button |
| 01d | 01d-keyboard-opens-menu | Enter on ⋯ opens the press-and-hold sheet |
| 02 | 02-stacks-menu | Stacks ▾ menu |
| 03 | 03-private-and-unlisted | Private & unlisted list with note and labels |
| 04 | 04-stacks-list | List view |
| 05 | 05-hold-pinned-stack | Hold sheet on a pinned Stack |
| 06 | 06-hold-unpinned-stack | Hold sheet on an unpinned Stack (Move faded) |
| 06b | 06b-hold-private-no-pin | Hold sheet on a Private Stack: no Pin to top |
| 07 | 07-pinned-toast | After Pin to top |
| 08 | 08-move-mode | Move mode bar, pinned tiles active, others faded |
| 09 | 09-move-dragged | After dragging a pinned tile |
| 10 | 10-select-mode | Select mode, nothing picked |
| 11 | 11-two-selected | Two selected, Delete 2 stacks |
| 12 | 12-delete-confirm | Delete confirm sheet |
| 13 | 13-deleted-toast | After deleting |
| 14 | 14-drafts | Drafts tab (tab slid into view) |
| 15 | 15-drafts-menu | Drafts ▾ menu |
| 16 | 16-drafts-select | Selecting drafts |
| 17 | 17-hold-draft | Hold sheet on a draft |
| 18 | 18-draft-opens-editor | Tap a draft → editor at Build |
| 19 | 19-back-draft-saved | Back from the editor, "Draft saved" |
| 20 | 20-buckets | Buckets tiles with progress |
| 21 | 21-saved-with-search | Saved tiles with bookmark buttons and the search box |
| 21b | 21b-unsaved-toast | After tapping a bookmark: tile gone, "Removed from Saved" (search hides at 6) |
| 22 | 22-reposts | Reposts tiles |
| 23 | 23-connect-owner | Connect tab (owner) |
| 24 | 24-more-sheet | ⋯ profile menu |
| 25 | 25-remix-off | Remix switch off |
| 26 | 26-visitor-stacks | Visitor: Follow, 3 tabs |
| 27 | 27-visitor-buckets | Visitor Buckets |
| 28 | 28-visitor-connect | Visitor Connect (no Message) |
| 29 | 29-visitor-more | Visitor ⋯ menu |

`overview-stacks.png`, `overview-drafts-tabs-settings.png`, `overview-visitor.png` and `overview-final-decisions.png` show the key states side by side.

## Scrolling and fixed parts

```
┌ status bar ───────────────────────────────┐
│ stack.                               (⋯)  │ fixed top bar, 2px ink bottom border
├───────────────────────────────────────────┤
│ (Y) You  @you  7 Stacks · 128 · 74        │ ┐
│ Bio…                                       │ │
│ (Stacks▾ Buckets Saved Reposts Dr…  ›)    │ │ one scroll area:
│ [Select bar / Move bar — sticky top]      │ │ header, tabs, content
│ ┌tile┐ ┌tile┐                             │ │
│ ┌tile┐ ┌tile┐                             │ ┘
├───────────────────────────────────────────┤
│ ( ⌂ Home  ⌕ Explore  [+]  (☺ Profile)  ✉ )│ fixed: the app's standard bottom nav
└───────────────────────────────────────────┘
```

- The bottom navigation is the app's own bar, unchanged: in-flow at the bottom (padding 8px 14px 24px), 64 px dark pill, yellow active item, yellow + button, Inbox badge. It sits in the same place on **every** tab, including short ones.
- The Select bar and the Move bar stick to the top of the scroll area.
- In Select mode the red Delete bar (padding 10px 20px 30px, button 48 px) overlays the bottom navigation.
- Sheets (⋯, hold, confirm) slide up from the bottom over a 35–40% ink backdrop: radius 28 px top, 2 px ink top border, a grab handle.

## Components

**⋯ button:** 36 × 36 circle, paper, 2 px ink border, 2px 2px 0 ink shadow, 16 px three-dot glyph.

**Tab bar:** pill container (radius 999, `oklch(93% 0.04 95)`, 2 px ink border, 3 px padding, 4 px gap), 14 px below the bio. Tabs are 30 px tall, padding 0 11px, Inter 12.5/800. Selected: ink background, cream text. ▾ chevron 11 px, rotates 180° when open. Edge arrows: 40–44 px zones inside the bar with a gradient from the bar colour and a 14 px ink chevron.

**Menus (Stacks ▾ / Drafts ▾):** 250 px wide popover under the tab bar, radius 20, 2 px ink border, 4px 4px 0 ink shadow, 6 px padding. Rows: 14/800 with icon, count and ✓. The selected visibility row is `oklch(95% 0.04 350)`.

**Tile (2 per row, 14 px gap):** square (1:1), radius 20, paper, 2 px ink border, 4px 4px 0 ink shadow, 12 px padding.
- Theme band: 46 px, theme colour, 2 px ink bottom border, emoji 22 px left, badges right ("📌 Pinned" solid, or "Draft" dashed: 20 px tall pill, 10/800).
- Title: Inter 13.5/600, 2 lines max.
- First 3 lines: IBM Plex Mono 10.5, numbers in pink.
- Buckets: 6 px green progress bar above the footer.
- Footer: 1 px divider, 10.5 px: count (left, no wrap), date / status / @handle (right; pink for Private/Unlisted).
- Select: 24 px check circle top-left (paper → pink with a white tick); selected tile gets a 3 px pink outline.
- Dragging: shadow grows to 8px 8px. Move mode: pinned tiles wiggle ±1° (260 ms); others 40% opacity.

**List row:** 13 px vertical padding, 1 px divider, 42 px theme square (radius 12, 2 px ink), title 14.5/600, meta 12 px, tag pills 10.5/800.

**Hold sheet:** item header (42 px theme square, Outfit 17/800 title, 12 px meta), then a white card (radius 18, 2 px ink) of 52 px rows (icon, 15/800 label, 11.5 px sub-label). Delete is red `oklch(50% 0.2 25)`. A disabled row is 45% opacity. Cancel below.

**Delete confirm:** centred Outfit 19/800 title, 13.5 px body, red 48 px **Delete** button `oklch(55% 0.21 25)`, then Cancel.

**⋯ sheet:** group labels 10.5/800 uppercase, 16 px above; groups are white cards (radius 18, 2 px ink) of 50 px rows (icon 16 px, label 14.5/700, value, ›). Log out sits 20 px below the last group as its own card: `oklch(95.5% 0.035 25)` fill, `oklch(50% 0.2 25)` 2 px border and 3px 3px 0 shadow, centred label 14.5/800 `oklch(48% 0.2 25)`.

**Switch:** 48 × 28 track, 22 px white knob with a soft shadow, no border. On: pink track, knob right. Off: `oklch(84% 0.02 300)`, knob left. 180 ms transitions. `role="switch"`, `aria-checked`.

**Connect card:** paper, radius 20, 2 px ink, 4px 4px 0 shadow. 60 px rows with a 36 px icon tile (radius 12, 2 px ink, coloured), name 14.5/800, handle 12.5 px, ↗. **Edit links** below: 44 px outlined pill.

**Toasts:** dark pill, 13/700, above the bottom navigation.

## Theme

Theme colour and emoji appear only on each tile's band, the list square and the hold-sheet square. Nothing else on the profile is themed.

## Design files

- `design/Profile v2 - Party Mode.dc.html`: the prototype source (all owner and visitor states). The canvas shows a Viewer setting (owner / visitor). Its sample data, toasts for unbuilt screens and the bottom-nav copy are prototype stand-ins; build against the real screens.
- `design/Create Flow Screen Party.dc.html`: the editor the Drafts tab opens (see the create-flow handoff).
- Live canvas (owner access): https://claude.ai/artifact/TV3bvj6MtWdXPp81GccJVD#page-Profile-v2---Party-Mode

## Added Nov 30 (final decisions)

**Search box (#01b, #21):** sits between the tab bar and the tiles. A white pill, height 40, padding 0 14px, 14 px below it, 2 px ink border, radius 999; a 15 px magnifier, then the input (Inter 14, ink, no border) and a ✕ when there's text. Not sticky: it scrolls with the tiles.

**Saved bookmark (#21):** a 32 px white circle with a 2 px ink border at the tile band's top right (where Pinned/Draft badges sit on other tabs), holding a filled ink bookmark. `aria-pressed="true"`, label "Unsave {title}". Tapping it doesn't open the tile.

**Keyboard ⋯ (#01c):** on a focused tile, a 32 px white circle with a 2 px ink border and a ⋯ (14/900) at top 7, right 8, above the badges. Hidden (`opacity: 0`, no pointer events) unless the tile or the button has `:focus-visible`. The focused tile gets a 3 px pink outline.

