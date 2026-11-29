# 06 · Implementation tasks

Each task is small and ends with something a person can see on a phone. They're listed in a workable order. The code today lives mainly in `web/src/app/create/CreateScreen.tsx` and `Create.module.css`, with drafts in `web/src/lib/drafts.ts`. Each task's acceptance checks are in `04-ACCEPTANCE-CHECKS.md`.

| Task | Scope | Visible outcome | Checks | Depends on |
| --- | --- | --- | --- | --- |
| **T1 · One-screen start** | Remove the Title and Description steps. Build shows title + description fields at the top. Caret in the title. One empty selected item. Progress 1/2 · 2/2. Drafts restore to Build or Finalize. Old drafts saved at "title"/"description" open on Build. | Tapping + lands straight on Build with the caret in the title | AC-1.1, AC-1.2, AC-10.1 | – |
| **T2 · Selected item card** | White card style. Done is the last element in the card. Toolbar and tags tray rendered outside, below the card. | The selected item looks like an open form card; the toolbar sits under it | AC-3.1, AC-3.2 | – |
| **T3 · Return, Done, tap-away** | Enter goes to the next existing item; it only adds at the end of a section. Enter on a blank item closes it. Section-heading Enter goes to the first item. Done closes. Tap-away removes blank items. Handle `beforeinput` `insertParagraph` for phone keyboards. | Typing a list never inserts surprise items; blank items vanish | AC-2.1–2.3, 2.5, 2.6, 2.8 | T2 |
| **T4 · Backspace deletes, Edit menu removed** | Backspace on a blank item, subheading or section heading (02 › 1.2). Remove the Edit button, its Reorder and Delete modes, and the trash icons. | No Edit or trash anywhere; backspace removes empties like Apple Notes | AC-2.4, 2.7, 3.3 | T3, Q3 |
| **T5 · Location** | Toolbar button, sheet, chip, toasts. Map to `city` / `is_place`. Remove the place question from Finalize. | The owner sets "📍 Mexico City" from Build and sees it on the card | AC-4.1–4.5 | Q5 |
| **T6 · Drag to reorder** | Long-press drag for items and sections, drop indicator, auto-scroll, Alt+↑/↓. Remove Finalize › Order/Arrange. | Press-hold and drag an item or section to a new spot | AC-5.1–5.3 | T4 |
| **T7 · Section arrows** | ↑/↓ on a selected section heading with the step/swap rules. Fade at limits. | A selected heading moves with its arrows | AC-6.1–6.3 | T6 |
| **T8 · Finalize preview card** | Replace the Finalize settings list and Preview page with the feed card on cream. Theme on the band and badge only. Expand in place. Line icons. | Finalize shows "This is how your Stack looks in feeds" and expands in place | AC-7.1, 7.2 | – |
| **T9 · Bottom bar + publish feedback** | ‹ Edit + Publish in Build's bottom-bar slot. Remove the "Fix N things" box. Faded Publish + toast. Keep the title sheet and failure sheet. | Publish sits where Finalize was; problems show as a toast | AC-9.1–9.6 | T8 |
| **T10 · Settings bar + menu panels** | Three-tab bar (sticky, centred when short). Panel attached to the bar with the reveal animation and scrim. Theme two rows, Privacy list, Category two rows (icon-free, selected = category colour). Reduce Motion. | Tapping Theme, Privacy or Category opens a smooth, attached menu | AC-7.3, AC-8.1–8.6 | T8 |
| **T11 · Edit mirrors create** | Edit stack opens the same Build → Finalize. Finalize starts from the Stack's theme, privacy and categories. The only action is **Publish**: replace the live Stack (same slug), set `updatedAt`, end on the Published screen. Conflict and failure sheets show before leaving Finalize. | Editing a published Stack is the same two screens as creating, ending with Publish | AC-11.1–11.4 | T1–T10 |
| **T13 · Remove Share update** | Remove Save / Save and share update / Share update, the note sheet, the 7-day cooldown, the "Updated: note" banner on the Stack page and feed cards, and feed/profile resurfacing. Stop writing `shared_at` / `update_note`; leave the columns until a cleanup migration (Proposed). | No Share update anywhere; edited Stacks keep their place in feeds | AC-11.2, AC-11.3 | T11 |
| **T14 · Published screen** | Share your Stack / Start another stack / Done (check the current web screen matches). Start another opens a fresh Build. Also used after an edit. | Three clear next steps after publishing | AC-12.1 | – |
| **T12 · Docs** | Apply `07-REPO-DOC-CHANGES.md` to the repo docs. Update e2e tests (`web/e2e/finalize.e2e.mjs`, `drafts.e2e.mjs`) to the new flow. | Docs and tests describe the two-step flow | – | answers to Q1–Q13 as they land |

Notes:

- Server-side publish checks (`check_publishable`, `publish_draft`, `apply_stack_edit`) already accept no category and no city (migration `20261202000000`). No schema change is needed for T1–T10 unless Q5 removes `is_place`.
- Keep stable item ids through drag and section moves (unchanged rule C-1).

- Links: keep the repo's 2-links-per-item and auto-link behaviour (decided Nov 29). The prototype's single link chip isn't a change to build (AC-12.2).
