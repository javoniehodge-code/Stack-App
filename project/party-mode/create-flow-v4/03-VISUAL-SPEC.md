# 03 · Visual spec: layout, scrolling, spacing, theme placement

All screenshots are a 350 × 874 pt phone frame at 2× (`screenshots/`). Tokens are the repo's existing ones (`ink oklch(22% 0.04 300)`, `cream oklch(98% 0.02 95)`, `paper oklch(100% 0 0)`, `pink oklch(55% 0.22 350)`, `yellow oklch(92% 0.17 100)`). Fonts: Outfit (titles), Inter (UI), IBM Plex Mono (item numbers). Sizes are CSS px at phone width.

## Screenshot index

| # | File | Shows |
| --- | --- | --- |
| 01 | 01-start-caret-in-title | Create opens on Build; caret in title, empty selected item, Finalize disabled |
| 02 | 02-description | Title entered, typing the description |
| 03 | 03-selected-item-card | White selected card, Done at its bottom edge, toolbar outside below |
| 04 | 04-new-blank-item-after-enter | Enter in the last item's subheading adds a blank item |
| 05 | 05-enter-on-blank-closes-item | Enter on the blank item closes it; nothing selected |
| 06 | 06-tags-tray-outside-card | Tags tray opens under the toolbar, outside the card (tray itself unchanged) |
| 07 | 07-location-sheet-empty | Location sheet, place hint + "It's not about a place" |
| 08 | 08-location-sheet-filled | City typed |
| 09 | 09-location-chip-and-filled-button | 📍 chip under description; Location button filled |
| 10 | 10-drag-in-progress | Item lifted while dragging (press and hold) |
| 11 | 11-after-drag | New order, renumbered |
| 12 | 12-section-selected-arrows | Selected section heading with ↑ ↓, no trash |
| 13 | 13-enter-in-section-heading-lands-on-first-item | Enter in heading selects the existing first item |
| 14 | 14-finalize-collapsed | Finalize: feed card (3 items), settings bar, Edit + Publish |
| 15 | 15-finalize-expanded-scrolled | Same card expanded in place, scrolled; bar stays pinned |
| 16 | 16-theme-menu-opening-midway | Panel mid-animation (reveal from the bar) |
| 17 | 17-theme-menu-open | Theme panel: colour row + emoji row |
| 18 | 18-theme-changed-band-only | New colour on the card band only |
| 19 | 19-privacy-menu | Privacy panel |
| 20 | 20-category-menu-empty | Category panel, none picked |
| 21 | 21-category-two-picked-rest-dim | Two picked, others dimmed |
| 22 | 22-finalize-settings-set | Panel closed; tabs show values |
| 23 | 23-build-title-over-limit | Red counter on Build |
| 24 | 24-publish-faded-toast | Faded Publish + toast with the first problem |
| 25 | 25-title-sheet | No-title sheet (unchanged) |
| 26 | 26-published | Published screen: Share your Stack, Start another stack, Done |
| 26b | 26b-start-another | After Start another stack: a fresh Build screen |
| 27 | 27-exit-with-content-draft-saved | Exit with content → Drafts, "Draft saved" |
| 28 | 28-autosave-not-saved-retry | Autosave failure pill |
| 29 | 29-publish-failed-sheet | Publish failure sheet |
| 30 | 30-edit-opens-at-build | Edit stack opens Build (1/2) with the published content, "No changes yet", Finalize at the bottom |
| 31 | 31-edit-unsaved-changes | After an edit: "Unsaved changes" |
| 32 | 32-edit-finalize-category | Edit › Finalize: Category menu, same as creating |
| 33 | 33-edit-finalize-publish | Edit › Finalize: ‹ Edit + Publish (no Save / Share update) |
| 34 | 34-edit-published | Publishing an edit ends on the Published screen |
| Q4 | q4-category-colour-options | Q4 comparison (B chosen: category colour) |

`overview-build.png` and `overview-finalize.png` show the key states side by side.

## Build screen

```
┌ status bar ─────────────────────────────┐
│ × Exit      ● Saved just now  Save draft│  fixed header
│ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬            1/2 · Build │
├─────────────────────────────────────────┤
│ Title (25px, −0.025em)                  │  ┐
│ Description (15/400 muted)              │  │
│ (📍 Mexico City)  chip, 30px tall       │  │ scrolls
│ 01 Item …                               │  │
│ ┌ selected card ──────────────────────┐ │  │
│ │02 Heading                            │ │  │
│ │   Subheading…                   Done │ │  │
│ └──────────────────────────────────────┘ │  │
│ [Section|Num|Bullet|Link|Tags|Location]⌄│  │ toolbar, outside the card
│ 03 Item …                               │  │
│ ＋ Add item                              │  ┘
├─────────────────────────────────────────┤
│ [            Finalize             ]     │  fixed bottom bar
└─────────────────────────────────────────┘
```

- **Fixed:** header (Exit, status, Save draft, progress) and bottom bar (padding 10px 20px 34px; button 48px tall, full width, black, radius 999).
- **Scrolls:** everything between them. When the keyboard is open, the selected card and its toolbar are scrolled into view above it.
- Selected card: white, 2px ink border, radius 16, shadow 4px 4px 0 ink, padding 10px 12px 8px, margin 4px −12px 8px. Item heading 16px/600, subheading 13.5px muted.
- Toolbar: white, 1px border `oklch(90% 0.025 95)`, radius 14, soft shadow, 8px under the card. Buttons are icon + label, at least 42–48px wide; the active format is pink-tinted. The Location button is ink-filled when a city is set.
- Section heading: 3px ink tick, 18px/800, 1.5px ink underline. When selected, ↑ ↓ buttons are 32px with 2px ink border and radius 10, 6px gap.
- Drag: the lifted row is white with a shadow and translates with the finger. The drop target is a 3px pink inset outline; a drop at the end shows a pink bar above Add item.
- **Theme does not appear on Build.**

## Finalize screen

```
┌ status bar ─────────────────────────────┐
│              (2/2 · Finalize)           │  fixed, label pill only
├─────────────────────────────────────────┤
│ ┌ feed card ─────────────────────────┐  │  ┐
│ │▓▓ THEME BAND 68px  (🌮 4 picks) (Just now)│  │
│ │ Y You @you                          │  │  │
│ │ Title (Outfit 32/900)               │  │  │ scroll area
│ │ Description 15px  (📍 Mexico City)  │  │  │ (card + caption)
│ │ 01 Item (16/600) · sub 13.5         │  │  │
│ │ ▍Section                            │  │  │
│ │ [ See all 4 picks ↓ ]               │  │  │
│ │ ♡ 🔖 💬                    Share ↗ │  │  │
│ └─────────────────────────────────────┘  │  │
│   This is how your Stack looks in feeds │  ┘
│   ── equal gap ──                       │
│ ┌ THEME ▴ │ PRIVACY ▴ │ CATEGORY ▴ ┐    │  settings bar (sticky)
│ └ 🌮 Gold  │ 🌐 Public │  None      ┘    │
│   ── equal gap ──                       │
├─────────────────────────────────────────┤
│ (‹ Edit) [          Publish          ]  │  fixed bottom bar
└─────────────────────────────────────────┘
```

- **Fixed:** the top label and the bottom bar (same box as Build's: padding 10px 20px 34px, 48px buttons; Edit is outlined with 2px ink, Publish is black, full width, 40% opacity when blocked).
- **Scroll area:** the card and caption scroll. The **settings bar is inside the scroll area with `position: sticky; bottom: 0`** and auto margins above and below:
  - short card: the bar sits **centred between the caption and the bottom bar** (equal gaps, about 26px each on a 874pt-tall phone screen) (#14, #22);
  - long or expanded card: the bar sticks just above the bottom bar while the card scrolls behind it (#15).
- Card: 16px from the screen edges; paper; 2px ink border; radius 22; shadow 5px 5px 0 ink; content padding 20px 20px 16px. Band 68px with a 2px ink bottom border. Author avatar 32px. Title Outfit 32/900, −0.6 tracking. Item rows have 15px vertical padding, 1px dividers, mono numbers 12px. "See all" button 44px tall, radius 14, `oklch(95% 0.03 95)`. Action row 12px 20px, 20px line icons.
- Settings bar: paper; 2px ink border; radius 20 (top corners become 0 while a panel is open); shadow 4px 4px 0 ink; 3 equal tabs, at least 52px tall, 2px ink dividers. Label 11px/800 uppercase with letter-spacing plus caret; value 12.5px/800. The active tab is yellow.
- Menu panel: absolutely positioned **directly above the bar, the same width**, sharing its border (2px ink, no bottom border, radius 20 20 0 0). It overlaps the lower card and does not push layout. Padding 12px 14px. Header: title (Outfit 16/800) and **Done** (30px, black pill). Rows scroll sideways with hidden scrollbars.
  - Theme: colour circles 36px (selected = 3px ink ring), emoji tiles 42×40, radius 11.
  - Category: pills 34px, padding 0 13px, 12.5px/800, no icons; selected = the category's own colour (`CATEGORIES[].color`) with a 1.5px ink outline, unselected = cream with a 1.5px `oklch(85% 0.025 95)` outline; dimmed at 45% when 2 are picked.
- Scrim: ink at 14% over the card area while a panel is open. It fades with the panel, and a tap closes the panel.
- Motion: panel `clip-path` reveal from the bottom, 300 ms `cubic-bezier(.2,.8,.2,1)`; inner content translateY 14px → 0; caret rotates 180°; tab content swap is a 220 ms fade/slide-in from 10px. With `prefers-reduced-motion`: no transitions.

## Where the selected theme appears

| Place | Theme shown? |
| --- | --- |
| Build screen | No |
| Finalize page background | **No**: stays cream |
| Finalize preview card, top band | **Yes**: theme colour + faint emoji wallpaper (opacity about 0.18) |
| Finalize card, picks badge | **Yes**: theme emoji ("🌮 4 picks") |
| Finalize settings bar, Theme tab value | Yes: emoji + colour name |
| Published Stack page, link page, feed cards, share image | Yes, as already specified in the repo (unchanged) |

## Design files

- `design/Create Flow Screen Party.dc.html`: the create-flow prototype source (Build, Location, drag, Finalize, menus, edit mode). It's a Claude Design canvas component, not a standalone page. Read it for exact styles, copy and logic. The relevant blocks are `isFinal` (Finalize markup), `_issues` (publish checks), `_lineEnter` / `_backspaceLine` / `_blurLine` / `_backspaceSec` / `_secStep` (keyboard and section rules), and `_dndPress` / `_dndMove` / `_dndDrop` (drag).
- `design/Stack App - Party Mode.dc.html`: the host app that embeds the create flow (entry from +, Drafts, publish failure sheet, Manage stacks › Edit stack, prototype network switch). The prototype still contains unused Share update code paths (`openShare`, `createShareUpdate`); they aren't reachable and must not be built.
- The prototype draws **one** link per item; build **two** per the repo spec.
- Live canvas (owner access, version 1795987351-ff8a): https://claude.ai/artifact/TV3bvj6MtWdXPp81GccJVD. Open "Stack App - Party Mode" and tap +.
