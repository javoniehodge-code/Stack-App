# Create flow v4 implementation plan

Prepared Nov 29, 2026 against `main` at `9815dff` (PR #68). This is a documentation handoff. V1–V10 are delivered (see their status below). Real-device validation (iOS Safari, Android Chrome) is pending, tracked separately: [phone testing checklist](phone-testing-checklist.md).

## Start here

1. Read the [confirmed changes](../project/party-mode/create-flow-v4/01-CHANGES.md), [flow and rules](../project/party-mode/create-flow-v4/02-FLOW-AND-RULES.md), and [visual spec](../project/party-mode/create-flow-v4/03-VISUAL-SPEC.md).
2. Use the repository [functional spec](stack-spec.md), this plan's reconciliation below, and the focused [create](user-flows/create-stack.md) and [edit](user-flows/edit-stack.md) guides. The imported full living spec is reference material.
3. Implement one named slice from this plan on a branch from current `main`. Trace its real UI, data access and validation before editing. Update the relevant acceptance checks in that slice.
4. Use the [screenshots](../project/party-mode/create-flow-v4/screenshots/) while implementing each visible change. Design and behavior land together.

The [overall build plan](party-mode-build-plan.md) keeps the wider product sequence. This redesign revises its editor/publish work and retires its Share update task. It does not restart authentication, profiles, feeds, Explore or Inbox, which already have implementations and production checks. The [checklist](create-flow-checklist.md) records what shipped and what this redesign supersedes. Recheck current code before deciding any other overall-plan task is complete.

## Confirmed changes

- Build and Finalize replace the four-step editor. Build contains title, description and picks, with title focus on entry.
- The selected pick is a white bordered card ending below Done. Its toolbar and trays are below it.
- Enter moves heading → subheading → next existing pick, adding only at the end of a section. Done closes. Backspace and tap-away remove empty content as specified.
- Location becomes a Build toolbar action for one optional city. Long-press drag and selected-section arrows replace the old reorder modes.
- Finalize uses an expanding preview and attached Theme, Privacy and Category panels. Theme colours apply to the preview band, with the page cream. Category pills use their category colours.
- Editing follows Build → Finalize → Publish and ends on Published. Share update, its note/cooldown UI, banners and edit-driven resurfacing are removed.
- Two links per pick, stable pick IDs, loose owner-only drafts, content limits, optional categories/city, permanent URLs and content-only Updated labeling remain requirements.

## Source reconciliation and decisions

The source ZIP is archived unchanged under [create-flow-v4](../project/party-mode/create-flow-v4/README.md). Its `06-TASKS.md` and `07-REPO-DOC-CHANGES.md` are input to this plan. Use the delivery order below rather than the raw task order.

| Topic | Repository finding or conflict | Implementation instruction |
| --- | --- | --- |
| Q3, section deletion Undo | The handoff leaves Undo unresolved. Current deletion includes Undo. | Resolve before V2 changes section deletion. Recommendation is the handoff's five-second section-removed Undo, but it is not yet an agreed decision. Preserve existing behavior until then. Other V2 card/typing work can proceed. |
| Q5, city and `is_place` | Drafts use `location` and `isPlace`; the DB uses `location` and `is_place`. The handoff calls the value `city` and leaves Remove semantics proposed. | Reuse the existing fields and keep schema compatibility. Confirm Save/Remove/not-a-place mapping before V3. Recommend Save sets `is_place=true`; not-a-place clears location and sets false. Do not remove the column or change older data for this layout work. |
| Q7, Remix and Answer entries | Current Remix/ask work is deferred in the wider plan. The new entry focus/prefill is undesigned. | Preserve any reachable existing prefill and attribution. Do not add either feature in this redesign. Get its design when that feature is built. |
| Q8, browser/OS Back (decided Nov 30: the handoff's proposal; see B below) | The raw handoff proposes Exit/Build/panel-close behavior without a decision. Shipped navigation and draft safeguards already exist. | Keep current safe Back/Exit behavior during early slices. Confirm panel-first and Build/Finalize history behavior before changing it in V6/V10. Do not add a history framework speculatively. |
| Q9, tablet and desktop | The handoff designs phones. The old spec's two-column Finalize uses the retired settings screen. | Preserve a usable responsive flow at existing widths. Defer new desktop layout/hover treatments until designed. No new trash buttons. |
| Q10, preview cutoff | Handoff preview says three picks and says it matches the feed. `StackCards.tsx` currently uses `FEED_MAX=5`. | Resolve three versus five before finalizing V5's cutoff. Reuse rendering where it matches. Do not change the actual feed's cutoff or visual design as an incidental preview refactor. V5 shell/expansion work can proceed independently. |
| Q11/Q12 | The old spec required a city in one test and used theme hint copy. Both conflict with confirmed decisions. | Spec test now permits no city/category. Omit compact-picker hint copy while preserving automatic theme suggestions. |
| Q13, long content | The prototype has not been verified with maximum title/links/tags. | Include long-title, two-link, three-tag and narrow-phone checks in V5/V6. Preserve text and accessible controls. |
| Missing title and validation | The sample patch says faded Publish explains problems, and a missing title opens a title sheet. | Preserve validation order. An empty title alone opens the title sheet. Over-limit or otherwise invalid content still blocks publishing, even though the feedback button remains tappable. |
| Publish failure and unknown status | The prototype says the Stack is safely a draft after any publish failure. The shipped flow distinguishes unsaved draft, confirmed draft, confirmed live and unknown status. | Keep `publish_status`, attempt IDs, retries and the non-dismissable unknown-state check. Never reopen editing or claim draft safety while publication is unknown. AC-9.5 must exercise the correct failure stage. |
| Published Done and order | The generic handoff says Done puts the Stack first, while the edit decision says no feed/profile bump. Featured and manually ordered lists also exist. | New publication follows existing ordering rules. Edited Stacks preserve their order. Done opens Profile › Stacks and must never reorder an edit. |
| Updated date | Handoff says `updatedAt` is set on edit, while explicitly preserving the content-only label rule. | Preserve the existing content comparison/trigger behavior. Theme, privacy, city and category changes alone must not produce an Updated label. |
| Existing draft versions | Drafts store `title`, `description`, `build`, `review`; older edit drafts have version-specific Finalize fallback rules. | Map old title/description steps to Build and review to Finalize at read time. Preserve draft identity, content versions and explicit cleared choices. Do not rewrite all drafts or add a migration for step labels alone. |
| Privacy during edit | `apply_stack_edit` currently saves content/theme/place/categories but has no visibility argument. | V8 must make Finalize privacy part of the same owner-authorized atomic edit. Do not write visibility while merely selecting it in the draft. |
| Conflict handling | The checklist still lists the two-device editor conflict as later work; the current `applyEdit` call does not send the draft's `baseVersion`. | Treat conflict detection as required work for V8. The server checks the base version before overwrite. Keep the draft until success or explicit conflict resolution. Do not label the dialog already implemented. |
| Removing Share update | Existing RPCs still accept `p_share`, feed order uses `feed_at`/`shared_at`, and there are historical stored values. | V8/V9 remove the reachable behavior end to end. Preserve historical ordering and data. Add a forward migration only where the current outcome requires it, including safe handling of stale callers. Do not drop historical columns or migrations as cleanup. |
| Preview actions | A live FeedCard has Like/Save/Repost/Comment/Share side effects and requires a published ID. | Reuse presentation without wiring draft preview controls to live social writes. Do not fabricate author identities, dates or counters as production data. |

All source proposals remain visibly labeled. The first implementation slice can start without resolving the later decisions.

## Code map from the current repository

| Existing code | Reuse or adapt |
| --- | --- |
| `web/src/app/new/page.tsx`, `app/drafts/[id]/page.tsx`, `app/create/page.tsx` | Entry, authentication, resumed drafts and published-edit entry. Keep links and session resume working. |
| `web/src/app/create/CreateScreen.tsx`, `Create.module.css` | Existing work model, limits, title sheet, tags/links, queued saves, publish problems, Finalize and Published state. Trace handlers before splitting or replacing UI. |
| `web/src/lib/drafts.ts`, `legacyDrafts.ts` | Loose draft content, versioned edit fallback, stable IDs and legacy conversion. |
| `web/src/lib/format.ts`, `types.ts` | Limits, two links, categories, themes and shared types. |
| `web/src/components/StackCards.tsx`, `ThemedStack.tsx`, `StackView.tsx` | Theme band, line/pick rendering, cards and title/date rules. Avoid routing a preview through published-only data/actions. |
| `web/src/components/Visibility.tsx` | Independent owner visibility changes and edit entry. Finalize changes have different save timing. |
| `web/src/app/s/[id]/DetailScreen.tsx`, `lib/queries.ts` | Update banners, real shared page, canonical links, feed/profile order and viewer-state queries. |
| `20261201000000_publish_checks.sql`, `20261202000000_easier_publish_edit_finalize.sql` | Publish attempts/status, immutable slug and existing apply-edit transaction. Inspect all later migrations before adding a new one. |
| `web/e2e/{drafts,picks,finalize,publish-checks,cards,links}.e2e.mjs`, `test-target.mjs` | Existing regression runners and disposable-target guard. Update affected navigation in each slice so its checks remain runnable. |

## Delivery sequence

One slice should be a complete path the user can review. Split a slice further if necessary, retaining its outcome and checks. Update this status table and the checklist in each implementation PR. The baseline is inspected, not reimplemented.

| Slice | User outcome | Source tasks | Prerequisites |
| --- | --- | --- | --- |
| V1 | Tap Create and write title, description and a pick on Build; refresh restores it. | T1, relevant T12 | None |
| V2 | Select and type through picks naturally, close with Done, and remove empty content. | T2–T4, relevant T12 | V1; Q3 for section-deletion Undo |
| V3 | Set, edit or remove the Stack's optional city from Build. | T5 | V2; Q5 |
| V4 | Reorder picks and sections on a phone or keyboard using the replacements. | T6–T7 and retirement portion of T4 | V2; selected-section behavior |
| V5 | See an expanding Finalize card and return to Build with all input kept. | T8, bottom-action part of T9 | V1; Q10 for cutoff |
| V6 | Set theme, privacy and up to two categories in attached panels. | T10 | V5; Q8 for changed browser-Back semantics |
| V7 | Publish through the new feedback and recovery UI without losing or duplicating work. | T9 | V3, V5–V6 |
| V8 | Publish edits to the same Stack, with atomic settings, conflict handling and a confirmed success screen. | T11 and required backend retirement from T13 | V4, V7 |
| V9 | View edited Stacks without Share update banners or resurfacing. | Remaining T13 | V8 |
| V10 | Share, start another or finish after either publish path, with phone and compatibility checks recorded. | T14 and final T12 pass | V8–V9 |

### V1 — Build opens directly and drafts survive

Implement the Build entry and two-step progress with title/description above the current pick editor. Focus the title through the real signed-in and sign-in-resume paths. Keep an empty selected numbered row in local UI without creating a server draft until content exists. Read old saved steps compatibly.

Acceptance is AC-1.1, AC-1.2, AC-10.1 and AC-10.2, plus reopen fixtures saved at each old step with their original ID/content. Confirm a second account cannot read or update a draft. Verify input over a limit still autosaves, Retry preserves text, and existing publish-status checks remain runnable after updating their entry steps. Leave typing, drag, Location and Finalize redesign to their slices.

**Status: delivered Nov 29.**

- `/new` and a signed-out start open Build with the caret in "Name your Stack", the optional description, and one empty selected numbered pick. Progress is `1/2 · Build` / `2/2 · Finalize`; the Title and Description screens and Build's Back are gone.
- Enter goes title → description → the selected (or first) pick, adding one only when there are none.
- The empty starting pick lives only on screen; no draft is written until something is typed. Its id comes from the server page (`startPick`) so server-rendered and hydrated pages agree on it.
- `editorStep()` in `lib/drafts.ts` reads older `title`/`description` drafts as Build when they open; `review` stays Finalize. Rows aren't rewritten until the next save.
- Focusing the title or description keeps an empty selected pick selected, so Enter from the description lands in it; removing blank picks on tap-away is still V2.
- Finalize shows at the bottom from the start, grey until a pick has text, while the empty pick stays selected and the caret is in the title or description (AC-1.1). It steps aside only while the caret is in a pick or section (the tags tray included), to leave room above the keyboard.
- Checks: `drafts.e2e.mjs` 9a–9e (start state after signing in and from /new, including Finalize visible and grey before any tap or focus change, Enter flow, Exit and reopen, drafts at each old step, owner-only access through the database's own rules) plus the existing autosave, over-limit, Retry and lost-reply checks; `picks`, `finalize`, `publish-checks` and `links` with their entry steps updated. `legacy-draft.e2e.mjs` is unchanged because its old phase drives the previous app build. Real-device keyboard behaviour (AC-10.2's airplane mode, phone return keys) is not verified.

### V2 — Selected card and typing

Implement the white card, Done at its lower edge and toolbar/tray below it. Add the exact Enter, Backspace, tap-away and section-heading transitions from handoff section 1.2. Handle actual phone return input, including composition and pasted line breaks, without duplicate events adding two picks. Preserve the two-link and three-tag behavior and all stable IDs.

Acceptance is AC-2.0–2.8 and AC-3.1–3.2 on iOS Safari and Android/Gboard, with toolbar/sheet taps retaining the selected pick and its data. Q3 must be answered before section-deletion Undo changes. Retain an available reorder action until V4 replaces it; retire the old Edit menu/trash controls with V4 so an intermediate release does not lose necessary controls.

**Q3 answered (Nov 29):** instead of a toast, the Build toolbar gets an **Undo** button that brings back the last thing removed (a section heading with its picks back under it, or a removed pick). It's greyed out when there's nothing to bring back. There's no full edit history.

**Checks for this delivery (written before coding, Nov 29).** Automated in Chromium set up as a phone unless marked otherwise:

- V2-1 (AC-2.0): "A" in a heading, Enter → caret in A's subheading; a reason, Enter → a new blank pick after A, selected; Enter → it closes and nothing is selected.
- V2-2 (AC-2.1): with A, B, C, add "X" to A's heading, Enter, Enter → caret at the end of B's heading; still three picks.
- V2-3 (AC-2.2): on C, Enter twice → a blank 04; Enter → it's gone, nothing selected.
- V2-4 (AC-2.3): a blank pick, then a tap on the description or the page background → it's gone. Taps on its toolbar or tags tray keep it.
- V2-5 (AC-2.4): Backspace on a blank pick → it's gone and the caret is at the end of the pick above (its subheading when it has one). On the first pick, the caret goes to the description. Backspace on an empty subheading → the end of its heading.
- V2-6 (AC-2.5): Done on a pick or a section heading closes it and adds nothing.
- V2-7 (AC-2.6): a section after B, "Centro", Enter → caret in C (the pick under it), no new pick. Enter on an empty section adds one pick.
- V2-8 (AC-2.7 + Q3): clear a section heading, Backspace → the heading goes, its picks join the section above (or become ungrouped), and the caret is at the end of the pick above. The toolbar's Undo brings the heading back over the same picks; then Undo is greyed out.
- V2-9 (AC-3.1, 3.2): the selected pick is a white card, 2px ink border, 16px radius, 4px offset ink shadow; Done is its last element; the toolbar and the tags tray are below the card, outside it.
- V2-10 (AC-2.8, emulated): a return key sent only as an input event (`insertParagraph` / `insertLineBreak`, as phone keyboards do) follows the same rules, adds one pick at most, and stores no line break. Return during IME composition does nothing.
- V2-11: pick ids, links and tags are unchanged after moving through picks with Enter; a refresh restores everything (draft recovery). V1's checks 9a–9e still pass.
- Not in V2: AC-3.3 (no Edit button, no trash), which goes with V4's replacements; real-device keyboards (AC-2.8 on iOS Safari and Gboard), recorded separately.

**Status: delivered Nov 30.**

- The selected pick is a white card (2px ink outline, 16px corners, 4px offset shadow) ending just below Done. The toolbar sits 8px under it, inset to the text column, and the tags tray under the toolbar, both outside the card.
- Return and Backspace follow 02 › 1.2: heading → subheading → next pick in the section (a new one only after the last), a blank pick closes, a section heading goes into its first pick; Backspace on an empty subheading, a blank pick or an empty section heading as specified. Done on a pick or a section closes it and adds nothing.
- A tap on the title, the description or the page removes a blank selected pick. Taps on its toolbar, tags tray or sheets don't. Keyboard moves from the title (V1's Return path) don't, so V1's start state and AC-1.2 are unchanged.
- A phone keyboard's return that arrives only as an input event (`insertParagraph` / `insertLineBreak`) runs the same rule, in the title, description, picks and section headings. Return during IME composition is ignored, whether it comes as a key or as an input event: nothing moves, is added, is removed or is written.
- Q3: the toolbar's **Undo** brings back the last removal: a pick, or a section heading with its picks and its latest name before it was cleared: the name it had when it was opened or last finished (Done, or the caret leaving it), updated by typing or by a replacement made in one change (a paste or an autocorrect), but not by the steps of deleting it. A rename made by deleting words (Centro West → Centro) counts once it's finished. Removals with the trash buttons, which stay until V4, also count, and keep their own Undo message.
- Reused: `restoreLine` and `restoreHeading` (the old Undo helpers), `select`/`prune`, `addLine`, `splitSection`, `finishLinks`, the focus effect and `writeText`. The section-heading merge moved into `mergeHeading`, shared by the trash button and Backspace.
- Checks: new `build-typing.e2e.mjs`, V2-1 to V2-11 plus V2-5c, V2-8b (Centro → West in one change → clear → Backspace → Undo restores West), V2-8c (Centro West → Centro by deleting words, Done, reopen, clear, Backspace → Undo restores Centro) and V2-10b (composing `insertParagraph` and `insertLineBreak` on a heading, the last subheading and a blank pick: no caret move, no pick added or removed), 15/15. V2-8b, V2-8c and V2-10b fail on the code before their fixes. `drafts` 32/32 (V1's 9a–9e included), `picks` 48/48, `finalize` 23/23, `publish-checks` 18/18, `links` 9/9. Entry steps in `picks` and `finalize` now press Return twice for the next pick, and `picks` uses the message's Undo for trash deletions.
- Not verified: real iOS Safari and Android/Gboard keyboards (AC-2.8); the emulated input-event return is covered. AC-3.3 waits for V4.

### V3 — Optional Location from Build

Implement the sheet, saved chip, toolbar fill and copy from screenshots 07–09. Reuse `location`/`isPlace` and the existing 80-character validation after Q5 is recorded. Opening a sheet and Cancel must not alter a draft. Draft edits never change the live Stack before Publish.

Acceptance is AC-4.1–4.5, no-city publication, saved-draft reopen, Cancel/Remove, and an over-limit city preserved with a clear error. Move the existing Finalize place/city inputs only when this complete path works. No schema cleanup in this slice.

**Q5 resolved (Nov 30, as recommended above):** `is_place` stays as a column and API parameter (`publish_draft`, `apply_stack_edit`) for compatibility; no schema change. The draft keeps `location` and `isPlace`.

- **Save** (or Enter) with a city: `location` = the trimmed city, `isPlace` = true.
- **It's not about a place:** dropped (agreed Nov 30, below), so nothing sets `isPlace` to false any more; older drafts and Stacks keep theirs.
- **Remove:** `location` = "" only; `isPlace` is left as it was.
- **Save with the field emptied:** the same as Remove.
- Nothing else shows or sets `isPlace`. Finalize's "Is this Stack about a place?" question and city field go.
- Publishing keeps today's rule (`finalChoices`): an unanswered `isPlace` counts as a place when there's a city or the theme's emoji is a place emoji, and only a place keeps its city. The Stack page shows the city only for a place, as now.

**Checks for this delivery (written before coding, Nov 30).** Automated in Chromium set up as a phone:

- V3-1 (AC-4.1): the toolbar reads Section, Numbered, Bulleted, Link, Tags, Location, Undo. Location opens "Where is this Stack?" with its help line, the 📍 field ("City, e.g. Mexico City") focused, and Cancel and Save, but no Remove while there's no city. Opening writes nothing to the draft.
- V3-2 (AC-4.2, changed Nov 30): even for a taco title, the sheet is only its title, the line "Location shows under the title and helps people find it in search.", the City field, Cancel and Save. There's no place hint and no "It's not about a place" (agreed Nov 30: Location is just an optional button, with as few words as possible).
- V3-3 (AC-4.3): "Mexico City", Save → toast "Location set to Mexico City"; a 📍 Mexico City chip under the description; Location filled ink. The draft has `location` "Mexico City" and `isPlace` true. Tapping the chip reopens the sheet with the city and Remove.
- V3-4: Cancel (and a tap outside) after typing "Oaxaca" changes nothing: same chip, same draft, no write.
- V3-5: Remove clears the city only (`isPlace` unchanged): chip gone, Location not filled.
- V3-6: an 85-character city is kept in full, with "85/80 · 5 over. Shorten it to publish." in the sheet; the chip shows; Finalize lists "City is 5 over 80 characters." and doesn't publish; a refresh keeps it.
- V3-7 (AC-4.4): Finalize has no "Is this Stack about a place?" and no City field; Finalize › Preview shows 📍 the city in its last row.
- V3-8 (AC-4.5): a Stack with no city publishes. One with a city publishes with `is_place` true and its `location`, and its page shows 📍 the city.
- V3-9: draft recovery: a refresh shows the chip and the filled button; a draft saved before V3 with a city and an unanswered `isPlace` shows its chip.
- V3-10: editing a published Stack, a Location change stays in the edits draft (the live Stack keeps its city) until it's published.
- Existing suites keep passing. Finalize and publish-checks steps that used Finalize's place question move to the Location sheet.

**Status: delivered Nov 30.**

- The toolbar has **Location** after Tags (then Undo). It's optional: nothing asks for it and a Stack publishes without one. It opens "Where is this Stack?" with one line, "Location shows under the title and helps people find it in search.", a 📍 City field ("City, e.g. Mexico City"), Cancel and Save, plus Remove once a city is set. The design's place hint and "It's not about a place" were dropped (agreed Nov 30).
- Save or Enter stores the trimmed city and toasts "Location set to {city}". Remove toasts "Location removed". Cancel, a tap outside and Escape change nothing.
- With a city set, a 📍 chip shows under the description (tapping it reopens the sheet) and Location is filled ink.
- Over 80 characters, the sheet says "N/80 · N over. Shorten it to publish."; the city is kept as typed and Finalize lists it, as before.
- Storage as in Q5. It reuses the draft's `location` and `isPlace`, `MAX_CITY`, `counter`, `finalChoices`, `publishProblems`, the link sheet's styles and `edit()` autosave. No schema or API change.
- Finalize's "Is this Stack about a place?" question and City field are gone (AC-4.4). The city still shows in Finalize › Preview and on the Stack page, as before.
- The toolbar now has seven buttons, so under the card they're slightly narrower than the design's six. They fit on phones 375px and wider; narrower ones scroll sideways.
- A city counts as draft content on its own (`hasContent`): on a fresh Stack, saving only a city makes a draft that autosave, a refresh, Exit and the leave-page warning all keep. An untouched editor still makes none.
- Checks: new `location.e2e.mjs`, V3-1 to V3-11, 11/11. V3-11 is a city-only draft: saved, refreshed, exited and reopened, while an untouched editor makes none. It fails on the code before that fix. `finalize` 23/23 and `publish-checks` 18/18, with their city steps moved to Location via a `setCity` helper, and Finalize checked for no place question. `build-typing` 15/15, `drafts` 32/32, `picks` 48/48, `links` 9/9.
- Not verified: real phones (the sheet with an on-screen keyboard). AC-4.4's city on the Finalize card came with V5.

### V4 — Drag, section arrows and removal of old controls

Implement long-press drag, the scroll-cancel threshold, edge auto-scroll, drop feedback, section grouping rules and Alt+↑/↓. Confirm IDs, links, tags and text travel with the pick across sections. Reuse current movement helpers where their semantics match. Decide whether a dependency is required only after that trace.

Acceptance is AC-5.1–5.3, AC-6.1–6.3 and AC-3.3. Check the first/last positions, ungrouped picks, whole-section moves, scroll without drag, cancellation and refresh. Remove Edit/reorder/delete modes and Finalize Arrange only once their replacement paths are present. Document how keyboard and assistive users perform the same moves without a long-press gesture.

**Decisions (Nov 30), replacing the design where they differ:**

- **Drag shows the result as it happens.** While a pick or heading is dragged, the rows it passes slide up or down to make room, so the list looks as it will after the drop. A pink line marks exactly where it will land. The design's prototype overlapped rows and left a stray gap; that isn't copied.
- **A section heading moves by itself**, by drag and by its ↑/↓ arrows. Its picks never move with it: the picks below a heading belong to it, so moving the heading changes which picks it holds. This replaces AC-6.2's whole-section swap and the plan's "sections carry their picks" (and Finalize › Order, which moved whole sections, goes).

**Checks for this delivery (written before coding, Nov 30).** Automated in Chromium set up as a phone:

- V4-1 (AC-5.1): press and hold pick 03 for about 0.3 s: it lifts (a white card with a shadow). Dragging it up, the picks it passes slide down to make room and a pink line shows where it will land. Releasing at the top makes it 01 and the others renumber. The drop leaves nothing selected; its id, text, link and tags are unchanged; the new order autosaves.
- V4-2 (AC-5.2): moving more than 8px before the hold completes starts no drag (nothing lifts, the order is unchanged), so the page can scroll. A plain tap still selects the pick.
- V4-3 (AC-5.3): a pick dragged below a section heading joins that section, and one dragged above the first heading becomes ungrouped.
- V4-4: dragging a section heading moves only the heading. Every pick keeps its place in the list, and the picks now below the heading are its picks.
- V4-5: dragging near the bottom edge of a long list scrolls it, and the drop lands where the line shows.
- V4-6: Alt+↑ / Alt+↓ moves a focused pick one place, across a heading at a section's edge, and moves a focused heading by itself one pick. This is the keyboard and assistive path; the selected heading's buttons are another.
- V4-7 (AC-6.1): a selected heading shows ↑ and ↓ (32px, 2px ink outline) and no trash. With ungrouped picks above, ↑ moves the heading up past one pick, which joins its section. ↓ on the last section moves it down past its first pick, which leaves the section.
- V4-8 (AC-6.2, changed): with two headed sections, ↑ on the second moves only its heading up past the first section's last pick. No whole-section swap.
- V4-9 (AC-6.3): ↑ is faded (30%) and does nothing on a heading at the very top; ↓ is faded on a last section with no picks.
- V4-10 (AC-3.3): no Edit button, no Reorder or Delete modes, no trash on any pick or heading, and no Finalize › Order. Removing still works by clearing and Backspace, with the toolbar's Undo (V2).
- V4-11: draft recovery. After a refresh, the dropped order, headings, ids, text, links and tags are as they were, and so is the Finalize › Preview order (the Finalize card since V5).
- Existing suites keep passing. Steps that used Edit › Reorder/Delete, trash or Finalize › Order move to the replacements.

**Status: delivered Nov 30.**

- **Drag:** press and hold an unselected pick or a section heading for 0.3 s (a light haptic where supported); moving more than 8px first is a scroll. The lifted row is a white card with an ink outline and shadow, and stays within the list. The other rows slide aside (160 ms; none with Reduce Motion) and a 3px pink line marks the landing gap. The landing place follows the finger even past the ends of the list. Near the scroll area's top or bottom edge the list scrolls by itself. The drop selects nothing.
- **Cancelling and the drag's lifecycle:** Escape, a cancelled touch (`touchcancel`), a cancelled mouse or pen pointer, the window losing focus, the page being hidden and leaving the page all end the gesture without moving anything: no lifted row, line or shifted rows, and auto-scroll stops. A cancelled touch pointer during a touch drag is left to the touch events (some browsers cancel the pointer while the touch goes on). Each gesture has a number, and ending one cancels its hold timer and queued measuring frames, so nothing left over can start a drag after a release, a cancel or leaving the page. A hold that completed isn't a tap, so letting go doesn't select the row. Normal touch scrolling is untouched: scrolling is only blocked while a drag is active.
- **A heading moves by itself.** `reorderRows` treats picks and headings as one list of rows and regroups: the picks below each heading are its picks; picks above the first heading are ungrouped. Ids, text, links and tags travel untouched.
- **Keyboard and assistive path:** Alt+↑/↓ on a pick (selected, or a focused row) uses `moveLine`; on a heading it uses `moveHeading`. The selected heading's ↑/↓ buttons (32px, 2px ink outline) use `moveHeading` too, and fade at 30% when no move is possible.
- **Retired:** the Edit button and its Reorder and Delete modes, the trash on picks and headings, Finalize › Order (`moveSection`, `deleteLine`, `removeSection`, `toggleArrange`, `pickEditMode` and their styles). Removing is by clearing and Backspace with the toolbar's Undo (V2).
- **Hydration ids:** sections loaded from a draft now get position-based ids (`sec-0`, …), and lines saved before picks had ids get a `pendingId` from the server page (`withPickIds`). Before, both were made separately on the server and in the browser, so the page pointed at ids the editor didn't have, and those rows couldn't be dragged or focused.
- Reused: `moveLine`, `moveHeading`, `select`/`prune`, `edit()` autosave, the existing focus effect and the selection rules.
- Checks: new `reorder.e2e.mjs`, V4-1 to V4-13, 13/13. V4-12 cancels an active, auto-scrolling drag by Escape, `touchcancel` and a mouse `pointercancel`. V4-13 lets go, or cancels the touch, while the measuring frames are held, then lets them run. Both check no lifted row, line or scrolling remains, the order is unchanged, and the next drag works. `picks` 45/45 (its Edit-menu delete and reorder checks now use Alt+↓, Backspace and the toolbar's Undo), `finalize` 23/23 (Order now on Build; section step uses the heading's ↑), `publish-checks` 18/18 (heading removed with Backspace), `drafts` 32/32, `build-typing` 15/15, `location` 11/11, `links` 9/9, and the three unit tests.
- Not verified: real phones (long-press against iOS text selection and the scroll gesture, the haptic). Touch drag is handled through pointer and touch events but was tested with a mouse pointer in Chromium.

### V5 — Finalize preview and bottom actions

Build the preview/caption, same-card expand/collapse and fixed Edit/Publish slot. Reuse theme/line presentation while isolating live actions. Keep the current theme/category/privacy choices reachable during this intermediate slice until V6 replaces their controls.

Acceptance is AC-7.1–7.3 and AC-9.1/9.6, with Q10 resolved for the cutoff. Check title length 60, 15 picks, five sections, three tags and two links, narrow widths, safe areas, scrolling, and no social writes when preview icons are tapped. Keep actual feed styling outside this slice.

**Decisions (Nov 30):**

- **Finalize opens on the feed card** (the v4 design). This replaces PR #69's decision that Preview shows only the opened Stack. The separate "Preview your Stack" page goes, along with its visitor's-view wording.
- **Q10: the card shows 5 picks before "See all N picks"**, the feed card's own number (`FEED_MAX` in `StackCards.tsx`), so the preview always matches the feed, not the design's 3.
- The settings bar (THEME / PRIVACY / CATEGORY) is V6. Until then the existing theme, privacy and category cards stay on Finalize under the caption, so nothing becomes unreachable. AC-7.3's equal gaps around that bar, and the bar staying pinned in AC-7.2, come with V6.

**Checks for this delivery (written before coding, Nov 30).** Automated in Chromium set up as a phone:

- V5-1 (AC-7.1): Finalize opens on a cream page with the Stack as a feed card. The band is in the theme colour with the emoji wallpaper, the "🌮 N picks" badge and "Just now". Then the author's name and @handle, the title, the description, the 📍 city chip, and the caption "This is how your Stack looks in feeds". The page background isn't the theme colour. The top has only "2/2 · Finalize" (no Exit, save status or Save draft), and there's no "Preview your Stack".
- V5-2 (Q10, AC-7.2): with 7 picks the card shows the first 5 and "See all 7 picks". Tapping it grows the same card to all 7, with no navigation, and the button reads "Show less", which shrinks it back. With 5 picks or fewer there's no button.
- V5-3: the card shows section headings and each pick's number (running across sections), heading, subheading, links and tags, in order.
- V5-4: the card's heart, bookmark, comment and Share aren't live. Tapping them writes nothing (no like, save or comment request), opens nothing and doesn't navigate.
- V5-5 (AC-9.1): the bottom bar holds an outlined ‹ Edit and a black Publish, where Build's Finalize button was (same bottom edge and height).
- V5-6 (AC-9.6): ‹ Edit returns to Build with everything kept: title, description, city, sections, picks and their ids. Finalize again shows the same card.
- V5-7: a 60-character title, 15 picks in 5 sections, picks with 3 tags and 2 links: the card wraps everything with no sideways overflow at 320px and 390px. Expanded, it lists all 15. The bottom bar keeps the safe area below it.
- V5-8: a refresh on Finalize reopens Finalize with the card (draft recovery), and Publish from it publishes ("Your Stack is live") with the chosen theme, privacy and categories.
- V5-9: until V6, the theme, privacy and category controls are still on Finalize. Changing the theme recolours only the card's band, not the page.
- V5-10: editing a published Stack, Finalize shows the same card and keeps its edit actions (Save & exit; V8 changes them), and ‹ Edit returns to Build.
- V5-11 (added Nov 30, review of PR #75): one autosave fails after a theme change on Finalize. "Not saved · Retry" shows just above ‹ Edit and Publish while the top stays only "2/2 · Finalize". Retry saves it without Edit or Publish, and after a refresh Finalize has the new colour.
- Existing suites keep passing. Steps that used the "Preview your Stack" page move to the card.

**Status: delivered Nov 30.**

- Finalize opens on the Stack's feed card: the theme band (🌮 N picks, Just now), the author, title, description, 📍 city chip and the picks, then "This is how your Stack looks in feeds". The top is only the "2/2 · Finalize" pill. The "Preview your Stack" page and its visitor's view (PR #69) are gone.
- The card shows 5 picks (`FEED_MAX`, Q10) and "See all N picks", which grows the same card; "Show less" shrinks it. Its heart, bookmark, comment and Share are drawn but not live.
- A failed autosave shows "Not saved · Retry" just above ‹ Edit and Publish (the same button and retry as Build's header), since Finalize's top is only its step.
- The bottom bar is an outlined ‹ Edit (was "Back") and Publish; editing a published Stack keeps ‹ Edit, Save & exit and Save & share until V8.
- Reused: `FeedPickRows` is taken out of the feed card (`FeedCardBody`) and used by both, with `ThemeBand`, `flatten` and `FEED_MAX`, so the preview can't drift from the feed. The real feed card is unchanged. New: `FeedCardPreview` in `StackCards.tsx`.
- Until V6, the theme, privacy and category cards stay under the caption; their old "This is how your card looks in feeds" line went with the new caption.
- Checks: new `finalize-preview.e2e.mjs`, V5-1 to V5-11 plus V5-2b (5 picks, no See all), 12/12. V5-11 fails on the code without Finalize's Retry. finalize 23/23 (its Preview check 7 now reads the card; ‹ Edit replaces Back), picks 45/45 (7f now checks the card says "You say"), publish-checks 18/18 (5b: Not saved · Retry shows above Edit and Publish), location 11/11 (V3-7 reads the card's city), reorder 13/13 (V4-11 reads the card), drafts 32/32, build-typing 15/15, links 9/9, the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
- Not verified: real phones (the safe area is checked by setting `--safe-bottom`, since Chromium has no notch). AC-7.3's equal gaps and the pinned settings bar come with V6.

### V6 — Attached settings panels

Deliver Theme, Privacy and Category panels together with their stored draft values and immediate visual feedback. Match screenshots 16–22, including the category-colour decision. Keep the page cream, theme band visible and the settings bar usable on short and expanded cards. Preserve the existing selected theme and explicit cleared categories when reopening old edit drafts.

Acceptance is AC-8.1–8.6, dismissal by Done/tab/scrim/Escape, keyboard focus/return, Reduce Motion, and old/new draft round trips. Verify Public/Unlisted/Private choices remain local to the draft until Publish. Address Q8 before adding browser/OS history interception. New wide-screen composition waits for Q9; keep all controls usable meanwhile.

**Decisions (Nov 30):**

- **Q8 is not answered, so V6 adds no browser/OS Back handling.** Back keeps today's behaviour. A panel closes with Done, its tab, the dimmed card or Escape.
- **Editing a published Stack shows Theme and Category only** until V8. Its privacy can't be published from the editor yet (`apply_stack_edit` has no visibility), so a Privacy tab there would offer a choice that does nothing. It stays in the Stack's ⋯ menu.
- Q4 = B (decided Nov 29): a picked category fills with its Explore colour. Q12: the theme hint lines go; the title still suggests the theme.
- The theme tab names the colour as the design does: Gold, Orange, Blue, Mint, Pink, Lime.
- Until V7, the red "Fix this before publishing" box stays under the caption; "Not saved · Retry" stays just above ‹ Edit and Publish.

**Checks for this delivery (written before coding, Nov 30).** Automated in Chromium set up as a phone:

- V6-1 (AC-7.3, #14/#22): Finalize shows one settings bar: THEME "🌮 Gold" (emoji and colour name), PRIVACY "🌐 Public", CATEGORY "None". Each tab is at least 52px tall. The old theme, privacy and category cards are gone. With a short Stack, the gap from the caption to the bar equals the gap from the bar to the bottom bar (within 2px).
- V6-2 (AC-7.2): with the card expanded, the bar stays just above ‹ Edit and Publish while the card scrolls behind it, and every tab can still be tapped.
- V6-3 (AC-8.1): tapping THEME turns the tab yellow and opens a panel ("Theme", Done, 6 colours, 12 emoji) sitting directly on the bar at the same width, over a dimmed card. The card's band is still visible above the panel. The tab says it's expanded.
- V6-4 (AC-8.2): a colour changes the card's band and the tab's name ("Blue"), and an emoji changes the band's wallpaper, badge and tab. The page background doesn't change. The choice autosaves.
- V6-5 (AC-8.3): tapping PRIVACY while Theme is open swaps the panel to "Who can see this" without closing. Unlisted saves to the draft, the tab reads "🔗 Unlisted", and the Stack is still unpublished (no row written).
- V6-6 (AC-8.4): in CATEGORY ("Optional · up to 2"), Food & Drink and Travel & Places fill with their Explore colours, the others dim to 45%, and a third tap toasts "Pick up to 2 categories. Remove one first." and changes nothing. The tab reads "Food +1". Tapping a picked one removes it.
- V6-7 (AC-8.5): the panel closes with Done, with the active tab, with a tap on the dimmed card, and with Escape. After each, the scrim is gone, nothing on the card was tapped through, and the choices are kept.
- V6-8 (keyboard): opening a panel moves focus into it, Tab reaches its choices and Done, and closing returns focus to its tab.
- V6-9 (AC-8.6): with Reduce Motion on, the panel and scrim have no transition. Without it, the panel animates (300ms).
- V6-10 (draft recovery): a refresh on Finalize keeps the theme, privacy and categories in the tabs, and with a panel open it reopens closed. An old draft (saved before V6) with a picked theme and cleared categories opens with that theme and "None".
- V6-11 (AC-9.3): publishing with the theme, privacy and categories untouched works, and publishing with them set saves them on the Stack.
- V6-12: editing a published Stack shows THEME and CATEGORY only, starting from the Stack's theme and categories, and Save & exit saves them.
- V6-13: "Not saved · Retry" still shows above ‹ Edit and Publish after a failed save from a panel, and Retry saves it (V5-11 still passes).
- V6-14: at 320px wide the bar's three tabs fit, a long category ("Entertainment +1") doesn't overflow, and the panel's rows scroll sideways.
- Existing suites keep passing. Steps that set theme, privacy or categories open the tab first.

**Status: delivered Nov 30.**

- Finalize's theme, privacy and category cards are replaced by the settings bar (THEME "🌮 Gold" · PRIVACY "🌐 Public" · CATEGORY "None" / "Food +1"), sticky at the bottom of the scroll and centred under a short card. A tab turns yellow and opens its panel on the bar, sharing its border, over a 14% scrim; tapping another tab swaps the panel. Done, the open tab, a tap on the card and Escape close it.
- Theme: 6 colours, then 12 emoji, in sideways rows; the band, wallpaper, badge and tab change at once. Privacy: the same three choices, saved to the draft only. Category: 12 text pills in Explore's order in two sideways rows, picked ones in their Explore colour, the rest at 45%; a third toasts "Pick up to 2 categories. Remove one first." A long category keeps its "+1" on the tab.
- Keyboard: opening moves the focus to the panel's current choice; closing returns it to the tab. Reduce Motion turns off the panel, scrim and caret transitions.
- Reused: `pickTheme`, `toggleCategory` (now toasts when full), the privacy rows, `finalChoices`, `edit()` autosave and the save queue, so draft recovery and "Not saved · Retry" work as before. Retired: the theme card and its hint lines (Q12), the Privacy and Categories cards and their styles.
- Checks: new `settings-panels.e2e.mjs`, V6-1 to V6-14, 14/14. finalize-preview 12/12 (V5-8/9/11 open the tabs), finalize 23/23 (theme, category and privacy steps open their tab; 4a reads the new toast; 14 ignores content clipped inside the sideways rows), picks 45/45, publish-checks 18/18, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
- Not verified: real phones (the sticky bar with Safari's toolbar, sideways scrolling by finger). AC-7.2's "4+ items" uses the feed's 5 (Q10). Browser Back with a panel open waits for Q8.

### V7 — Publish feedback and recovery

Replace the red Finalize box with faded, tappable Publish and first-problem feedback. Keep validation on Build, the title sheet, save queue and confirmed publication checks. Reuse the existing retry and publish-status machinery rather than replacing it with the prototype's simplified success/failure assumption.

Acceptance is AC-9.2–9.6, a title-sheet value surviving failure/refresh, loss of the save response, loss of the publish response, unknown status and late replies. Repeat taps/retries produce one Stack. Categories and city can stay empty. Validate the same rules at the server boundary.

**Decisions (Nov 30):**

- **No red box.** Finalize no longer lists problems or shows "Fix N things on this page to publish." under Publish. Publish is faded (40%) while something needs fixing, but still tappable: a tap toasts the first problem with "(+N more)", and Build's red counters show where (unchanged).
- **The failure stages stay distinct** (as the plan requires), worded as the design's #29 where that's true:
  - the draft didn't save, so nothing was sent: "Couldn't publish" with the existing save wording, Try again and Keep editing (unchanged);
  - the publish was sent with no answer, and the status check says it's still a draft: now the "Couldn't publish" sheet from #29, "Your stack is safe as a draft. Check your connection and try again.", with Try again and Keep editing (it was a toast);
  - the check fails too: "Publish status unknown" with only Check again (unchanged; editing stays closed).
- **Server boundary: already in place, so no migration.** Every rule the app checks before publishing is also refused by the server: the stacks table's write trigger (title 60, description 160, on every path including the older `save_stack`), `normalize_sections` (15 items, 5 sections, heading 80, subheading 100, 3 tags, tag 20, 2 links, one price) and `check_publishable` (a title, an item, no empty section, city 80). V7 adds a check that proves it rather than a change.
- Editing a published Stack keeps Save & exit until V8; it loses the red box too.

**Checks for this delivery (written before coding, Nov 30).** Automated in Chromium set up as a phone:

- V7-1 (AC-9.2, #24): with a 62-character title, Build shows the red counter. Finalize has no red box and no "Fix … to publish" line. Publish is faded but tappable: a tap toasts "Title is 2 over 60 characters." and sends nothing (no publish request, no Stack). With a second problem the toast adds "(+1 more)".
- V7-2: after ‹ Edit and shortening the title, Publish is full strength and publishes.
- V7-3 (AC-9.3): with category, city and theme untouched, Publish works.
- V7-4 (AC-9.4, #25): with no title, Publish opens "Name your Stack to publish". Its Publish is off (a tap sends nothing) until something is typed; Not now closes it with nothing published.
- V7-5: a title typed in that sheet survives a failed publish and a refresh (publish-checks 10, kept).
- V7-6 (AC-9.5, save stage): the draft save fails: "Couldn't publish" with the save wording, Try again and Keep editing, "Not saved · Retry", no Stack. Try again publishes exactly one Stack.
- V7-7 (AC-9.5, publish stage, #29): the publish's reply is lost and the check says it's still a draft: the "Couldn't publish" sheet says "Your stack is safe as a draft. Check your connection and try again." with Try again and Keep editing. Keep editing returns to Finalize with everything kept; Try again publishes exactly one Stack.
- V7-8: unknown status keeps editing closed with only Check again (publish-checks 6b and 7b, kept).
- V7-9: late replies: a publish committing during the check opens the live Stack; one arriving after "still a draft" is refused (publish-checks 7c and 7d, kept).
- V7-10: tapping Publish three times fast, and Try again twice fast, makes exactly one Stack.
- V7-11 (server): publish_draft and apply_stack_edit refuse a 61-character title; save_stack refuses to publish a 200-character description; 16 items, 6 sections, an 81-character heading and 4 tags are refused; a 60-character title publishes.
- V7-12: editing a published Stack with a problem: no red box, Save & exit faded, a tap toasts the first problem and saves nothing.
- Existing suites keep passing; publish-checks steps that read the red box read the toast instead.

**Status: delivered Nov 30.**

- Finalize's red "Fix this before publishing" box and the "Fix N things on this page to publish." line under Publish are gone. Publish (and Save & exit when editing) stays faded at 40% but tappable, and a tap toasts the first problem with "(+N more)", as before.
- A publish whose reply is lost and that the server confirms is still a draft now shows "Couldn't publish · Your stack is safe as a draft. Check your connection and try again." with Try again and Keep editing (screenshot 29; it was a toast). The failed-save sheet keeps its own wording and gets the same 📡 tile. "Publish status unknown" is unchanged; when its Check again finds a draft, it now shows the same safe-as-a-draft sheet.
- One publish at a time: a guard in `doPublish` ignores taps that land before the button shows it's busy. Without it, three taps in one moment sent three publish requests (the server's draft and attempt checks still kept it to one Stack).
- Reused unchanged: `publishProblems`, the title sheet, the save queue, `publish_status`, attempt ids, `settlePublish` and its unknown state. No server change: the server already refuses every rule the app checks (V7-11 proves it).
- Checks: new `publish-feedback.e2e.mjs`, V7-1 to V7-4, V7-6, V7-7 and V7-10 to V7-12, 9/9; V7-5, V7-8 and V7-9 are publish-checks 10, 6b, 7b, 7c and 7d. publish-feedback 9/9, publish-checks 18/18 (checks 1–5 read the faded Publish and its toast instead of the red box; 6, 6b, 7d and 10 read the new safe-as-a-draft sheet), settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11 (V3-6 reads the toast), reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
- Not verified: real phones and a real airplane mode (the browser's connection is cut per request instead).

### V8 — Publish an edit safely

Wire Build → Finalize → Publish to the existing live Stack and the Published screen. Trace `apply_stack_edit` and draft `base_version` before coding. Include owner-only atomic writes for content, theme, privacy, city and categories. Add the missing conflict/version check and explicit overwrite path as required. Update only the fields that should affect Updated.

Acceptance is AC-11.1–11.4 plus owner/second-user direct RPC checks, deleted Stack/stale editor refusal, a two-device conflict, and failures without partial visibility/content changes. Preserve Stack ID, slug, engagement, surviving pick IDs, feed chronology and profile order. Metadata-only publication does not add Updated. A successful response consumes the edit draft and shows Published. An uncertain response must recover without recreating/loss of edits.

This slice removes editor Save/Share controls and stops exposing the share-note path. Any needed migration must safely constrain reachable old `p_share` callers so the confirmed no-resurfacing rule holds. Use an additive forward migration and compatible signatures where possible. Test upgrade and rollback in the disposable database and document actual app/database release order. No production migration is part of implementation validation.

**Trace (Nov 30).** Editing saves through `apply_stack_edit`, which writes content and the Finalize choices but not privacy, and checks no version. The edit draft keeps `base_version`, the live Stack's `updated_at` when the edit began, but nothing compares it. `updated_at` moves only when the title, description or picks change (the write trigger fires on those columns), so it can't see a theme, privacy, city or category change made elsewhere. `apply_stack_edit` with `p_share` still sets `shared_at`/`update_note` and clears `profile_position`, which resurfaces the Stack.

**Decisions (Nov 30):**

- **One migration is required** (`20261206000000_publish_stack_edits.sql`, additive):
  - `stacks.edited_at`: moves on any change to the title, description, picks, theme, place, city, categories or privacy (a trigger), never on counts. It's backfilled from `updated_at`, so edits begun before the migration still match. The editor's version is now `edited_at`.
  - `publish_stack_edit(...)`: the owner's whole edit in one transaction (content, theme, place, city, categories and privacy). It refuses a changed Stack with "this stack changed on another device" (`40001`) unless `p_force` (Replace with my version). Content is written only when it changed, so only that marks Updated. It never touches `shared_at`, `published_at`, `profile_position`, the slug or counts. It removes the edit draft. A repeat of an attempt that went through returns success without writing again, even after later edits.
  - `edit_status(id, attempt)`: after a lost reply, waits for an edit still running and says applied or not; if not, that attempt is stopped, so a late arrival can't overwrite (as `publish_status` does for new Stacks). Every attempt's outcome, applied or stopped, is kept in `edit_attempts` (cleared after 30 days): stopping a later one never lets an earlier one through, and replaying an applied one (even a forced Replace) never undoes later edits.
  - `apply_stack_edit` stays for older app versions, but `p_share` is ignored: it saves without resurfacing, note or profile change.
- **The editor:** Finalize's bottom bar is ‹ Edit and Publish when editing too; Save & exit, Save & share and the update-note sheet go (the Stack page's "Updated: note" banner and the old columns are V9's). Privacy is a Finalize tab when editing too, saved to the draft until Publish.
- **Success** shows the Published screen (#34) on the same address; Done goes to Profile without reordering.
- **Two devices:** "This stack changed on another device" (spec Flow 2) with Replace with my version and Cancel and keep editing.
- **Failures:** "Couldn't publish · Couldn't save your changes. Your edits are safe here." with Try again and Keep editing (spec Flow 2) when the edit is confirmed not applied; "Publish status unknown" with Check again when even the check fails; a deleted Stack says so and keeps editing closed to publishing.
- **Release order:** database first, then the app (the new app needs the new functions; the old app keeps working on the new database). Rollback steps are in `docs/v8-release.md`.

**Checks for this delivery (written before coding, Nov 30).** Automated in Chromium set up as a phone, plus direct database calls as two accounts:

- V8-1 (AC-11.1): Manage stacks › Edit stack opens Build 1/2, "Editing a published stack", with the published title, description, picks and Location chip.
- V8-2 (AC-11.2): Finalize shows the Stack's theme, privacy and categories on three tabs. The bottom bar is ‹ Edit and Publish only: no Save & exit, Save & share or update note anywhere.
- V8-3 (AC-11.3): changing the theme, privacy (Unlisted) and a category, then Publish: the Published screen (#34). The Stack has the same id and address, the new theme, privacy and categories, its likes and saves, and its pick ids. It says Published (not Updated), and its feed and profile position is unchanged.
- V8-4: changing a pick and publishing marks it Updated today, keeps surviving pick ids and the address, and doesn't move it in the feed or on the profile.
- V8-5 (AC-11.4): an edit then Exit leaves the live Stack unchanged and Drafts shows "Unsaved edits to a published stack"; reopening it continues the edit.
- V8-6 (two devices): the Stack's theme is changed elsewhere after the edit began. Publish shows "This stack changed on another device…" with Replace with my version and Cancel and keep editing. Cancel changes nothing and keeps the edit. Replace publishes this version.
- V8-7: the same for a privacy change made in the Stack's ⋯ menu after the edit began.
- V8-8 (lost reply, applied): the edit commits but the reply is lost: the app finds it applied and shows Published; no conflict, no second write, the draft gone.
- V8-9 (lost reply, not applied): the request never arrives: "Couldn't publish · Couldn't save your changes. Your edits are safe here." with Try again and Keep editing; nothing changed on the Stack; Try again publishes once.
- V8-10 (late reply): a save arriving after the check said not applied is refused; the Stack is unchanged; publishing again works.
- V8-11 (database, as owner and as a second account): another account's publish_stack_edit and edit_status are refused and change nothing; a stale version is refused (`40001`) with nothing written; force replaces; a failing rule (title 61) writes nothing, not even privacy; a deleted Stack is refused; apply_stack_edit with p_share saves without setting shared_at or update_note or clearing profile_position; counts don't move edited_at.
- V8-12: the migration applies cleanly to the test database, and its rollback (docs) restores the previous functions and drops the new ones; applying it again works.
- V8-13 (added Nov 30, review of PR #78): two attempts stopped in turn (A, then B): replaying A, then B, is refused, and A stays refused after another status check; the Stack is unchanged; the next try publishes.
- V8-15 (added Nov 30, second review of PR #78): forced attempt A (Replace with my version) succeeds, B publishes newer changes, then A is replayed with its original payload and force flag: it returns without writing, and B stays intact.
- V8-14 (added Nov 30, review of PR #78): a settings change made just before Publish (before autosave runs) survives a conflict, Cancel and a refresh: Publish saves the edit draft first.
- Existing suites keep passing; steps that used Save & exit or Save & share publish instead.

**Status: delivered Nov 30** (database first, then the app: `docs/v8-release.md`).

- Migration `20261206000000_publish_stack_edits.sql` as decided above; rollback `web/supabase/rollbacks/20261206000000_publish_stack_edits.down.sql`. Upgrade, rollback, re-apply and a second re-apply were run on the test database.
- The editor publishes edits with `publish_stack_edit` (the edit draft's starting version is now `edited_at`), shows the Published screen on the Stack's own address, and has the Privacy tab when editing. Save & exit, Save & share, the update-note sheet and `shareInfo` are gone from the editor (the Stack page's "Updated: note" banner and the old columns are V9's).
- Two devices: "This stack changed on another device" with Replace with my version and Cancel and keep editing. Lost replies: `edit_status` (applied → Published; not applied → "Couldn't save your changes. Your edits are safe here."; check failed → Publish status unknown). A deleted Stack: "This Stack was deleted, so these edits can't be published."
- Review fixes (PR #78): edit_status kept only the last stopped attempt in a column, so stopping B let a late A through; stopped attempts now go in `stopped_edit_attempts` and stay refused. Publishing an edit skipped the pending autosave, so a change made just before Publish lived only on screen after a conflict or failure; Publish now saves the edit draft first (a failed save shows the "Couldn't publish" save sheet and "Not saved · Retry"). V8-13 and V8-14 failed on the code before these fixes and pass after. Second review: an applied attempt was remembered only as the Stack's latest (`edit_attempt`), so after edit B a replayed forced A (which skips the version check) overwrote B; applied attempts now go in the same table (`edit_attempts`, which replaces `stopped_edit_attempts` and the `edit_attempt` column). V8-15 failed on the previous migration (the replay restored "Forced A.") and passes now.
- Changed behaviour: editing no longer ends by going back to where it was opened from (the Nov 27 Save & exit rule). It ends on the Published screen, whose Done goes to Profile, as for a new Stack. The finalize checks 13 and 16 and cards check 14 now test that, and that the Stack doesn't move in the feed.
- Checks: new `edit-publish.e2e.mjs`, V8-1 to V8-11 and V8-13 to V8-15, 14/14; V8-12 by hand on the test database (above). edit-publish 14/14, publish-feedback 9/9 (V7-12 taps the faded Publish), publish-checks 18/18, settings-panels 14/14 (V6-12 has the Privacy tab and publishes), finalize-preview 12/12, finalize 23/23 (edits publish; 13 and 16 end with Done on the profile; 12a's old draft starts from the Stack's version), picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22 (14: the Stack keeps its place in For you), the three unit tests, tsc, and eslint (0 errors, 3 earlier warnings).
- Not verified: real phones; production (no production migration was run).

**Follow-up (Nov 30): the two-device conflict hung in production.** `publish_stack_edit` refused a changed Stack with SQLSTATE `40001`. That code means "serialization failure", and PostgREST 14.5 (production's version) retries it: the request never answers, the editor stays on Publishing…, and the retries continue about 3,000 times a second on one database connection after the person gives up. (The V8 checks ran on PostgREST 16.6, which returns it.) Nobody had hit it in production (no such loop running, read-only check).

- **Fix:** the refusal uses `PT409` instead (PostgREST answers HTTP 409 Conflict, and never retries it). Migration `20261207000000_edit_conflict_code.sql` redefines `publish_stack_edit` only, with the same signature and grants; nothing else changes. The editor shows the dialog for `PT409`, and still for `40001`.
- **Checks (written before coding):**
  - C-1: on PostgREST 14.5, edit-publish's V8-6 and V8-7 (theme or privacy changed on another device: the dialog, Cancel, Replace) pass. They fail on the current code.
  - C-2: through the API on 14.5, a stale publish answers within a second with HTTP 409 and code `PT409`, and the database shows no retry loop afterwards.
  - C-3: V8-11's database refusals still hold (stale refused, force replaces, owner only, nothing written on a failure).
  - C-4: the migration applies to the test database, its rollback restores the V8 function (`40001`), and it applies again.
  - C-5: an app without this change, on the new database: a conflict shows "Couldn't publish · Your edits are safe" (it checks edit_status), and doesn't hang.
  - The full set passes on 14.5.
- **Status (Nov 30):** C-1 to C-5 pass on PostgREST 14.5 (edit-publish 14/14; V8-6 timed out before the fix). Release steps and rollback: `docs/edit-conflict-release.md`. Applied to production Nov 30; the app ships with its merge. Full set on 14.5 passes.

### V9 — Remove Share update presentation and resurfacing

Finish removal across real Stack pages, feed cards, shared helpers and backend paths. Keep the normal content Updated date. Preserve existing `shared_at`, `update_note`, `feed_at` and manual order history unless a separately reviewed migration is necessary for the specific removal outcome. Do not re-sort old posts by wiping dates.

Acceptance is absence of the old controls, cooldown/note copy and banners across reachable surfaces, and unchanged relative order after content or metadata edits. Exercise an old client request, profile reorder, featured Stack and Following repost ordering. Remove unused feature code after tracing its callers.

**Trace (Nov 30).** Since V8 nothing writes `shared_at`, `update_note` or `profile_position` on an edit: `publish_stack_edit` never touches them and `apply_stack_edit` ignores `p_share`. What's left is presentation: the green "Updated: note" banner (`UpdateBanner` in `StackCards.tsx`) on feed cards (For you, Following, Explore results) and on the Stack page (through `ThemedStack`'s `banner`), its CSS, the `shared_at`/`update_note` fields in `types.ts`, and the editor's unused `EditTarget.sharedAt`. Ordering still reads the stored history: For you and the profile sort by `feed_at` (`coalesce(shared_at, published_at)`), Following by `coalesce(shared_at, published_at)` and repost times.

**Decisions (Nov 30):**

- **No migration.** The removal outcome needs none: no path writes the old columns any more. Stacks shared in the past keep their place, from the stored `feed_at`/`shared_at` (the plan's "do not re-sort old posts by wiping dates"). `apply_stack_edit` stays as V8 left it for older app versions.
- **The app:** the banner, its CSS, the `banner` slot on `ThemedStack`, the `shared_at`/`update_note` type fields and `EditTarget.sharedAt` go, with stale comments. The normal content date (Published / Updated) stays.

**Checks for this delivery (written before coding, Nov 30):**

- V9-1: a Stack whose stored history has a share from yesterday with a note shows no "Updated:" banner or note on its Stack page, its For you card, its Following card or its Explore search result. Its date label still reads from its content (Published, or Updated after a content edit).
- V9-2: no reachable screen shows Share update, an update note, or a cooldown (browser text checks on the editor's Finalize while editing, the Stack page and Manage stacks; and no `update_note`/`shared_at`/`UpdateBanner` left in `web/src`).
- V9-3 (database, order): with three Stacks (one with a past share), a manually ordered profile and a featured Stack, a repost in Following: publishing a content edit, then a metadata-only edit, then an old client's `apply_stack_edit(..., p_share => true, note)` leaves the For you, Following and profile orders exactly as before, and the stored `shared_at`, `update_note`, `feed_at` and `profile_position` unchanged.
- V9-4: the same three edits through the app (browser): For you, Following (with the repost) and the profile (manual order, featured first) keep their order.
- Existing suites keep passing.

**Status: delivered Nov 30** (app only; no database change, so no release order: roll back by reverting the app).

- Removed: `UpdateBanner` and its 7-day window (`StackCards.tsx`), its use on feed cards and the Stack page, `ThemedStack`'s `banner` slot, the two CSS blocks, `shared_at`/`update_note` on the `StackRow` type, and the editor's unused `EditTarget.sharedAt`. Comments that named Share update or `apply_stack_edit` as current now name `publish_stack_edit`, and explain that `feed_at` keeps older shares' places.
- New checks: `web/e2e/share-update.e2e.mjs` (V9-1, V9-2, V9-4, 4/4) and `web/supabase/tests/share_update_retired.test.sql` (V9-3). V9-3 fails on the pre-V8 `apply_stack_edit` (For you went from Three, One, Two to Two, Three, One), so it catches resurfacing. Others see a profile in its manual order; only the author's own profile puts the featured Stack first (as before), and the suite checks both.
- Full set on the final code, in Chromium set up as a phone on the disposable test environment: share-update 4/4, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, links 9/9, cards 22/22, explore 22/22, sign-in 79/79 (with the Google stand-in), the guard, callback and old-draft recovery tests, reconcile-guard, and the database tests (share_update_retired, drafts, pick_model, finalize, email_code_sign_in, gmail_alias_accounts, reconcile_email_keys). Production build, tsc and eslint (0 errors, 3 earlier warnings).
- Test environment: PostgREST must be v16.6. On v13.0.4 the "changed on another device" reply (`40001`) never arrives and V8-6 times out (see `web/e2e/README.md`).
- Not run: `legacy-draft.e2e.mjs old|new` (needs a build of the previous app; V9 doesn't touch drafts), the Gmail race scripts (`gmail_alias_*.sh`, older migrations), real phones and production.

### V10 — Published completion and verification

Reuse the current three-action Published screen, changing only what the new paths require. Start another creates a fresh local Build, title focus and new identity on first save. Done opens Profile › Stacks without bumping an edit. Share uses the actual published ID/canonical URL and correct visibility behavior.

Acceptance is AC-12.1–12.2, new and edited success paths, and all previously agreed draft/status/slug protections. Use signed-out, owner, second-account and blocked-account roles for changed access paths. Record phone/browser/width and real-device keyboard results separately from Chromium emulation. The source QA includes both iOS Safari and Android Chrome. Report unavailable device checks explicitly.

**Trace (Nov 30).** The three-action Published screen exists ("Your Stack is live", title · count, Share your Stack, Start another stack, Done) and is reached by both paths: `finishPublish` (new) and `finishEdit` (V8). Share uses the loaded Stack's readable address (`stackPath`), opening the share sheet, or the system share / copy link before it loads. A private Stack asks to change its privacy first. Start another is a full load of `/new` (a blank draft, new id, caret in the title). Done is `router.replace("/profile")`, whose default tab is Stacks. AC-12.2 (two links, the third refused, auto-links) is already covered by picks checks 12–15. The only existing Published-screen check is picks 18d (the three buttons exist).

**Checks (written before coding, Nov 30).** A new suite, `published.e2e.mjs`, in Chromium set up as a phone:

- V10-1 (AC-12.1, new): publishing a new Stack shows Your Stack is live with its title and count, and the three actions. The address is the Stack's `/{username}/{slug}`.
- V10-2 (Share, public): Share your Stack opens the share sheet with that address. A signed-out visitor and a second account open it and see the Stack.
- V10-3 (Start another): a fresh Build with an empty title holding the caret. Nothing from the published Stack. No draft until something is typed; the first save makes a new draft (new id) and leaves the published Stack alone.
- V10-4 (Done, new): Profile › Stacks, with the new Stack first.
- V10-5 (edit): publishing an edit shows the same screen. Share uses the same address (slug unchanged). Done shows the Stack in the same place as before, not moved first. Start another opens a fresh Build, not the edit.
- V10-6 (privacy): an Unlisted Stack's Share opens the sheet, and the link works signed out. A Private one asks to change its privacy instead of sharing, and its address shows nothing to a signed-out visitor or a second account.
- V10-7 (blocked): an account the author blocked opens the shared address and doesn't see the Stack.
- V10-8 (widths): at 320, 390 and 430 px wide and on a 1280 px desktop, the three actions are visible and tappable, with nothing cut off or scrolling sideways.
- Real phones (iOS Safari, Android Chrome), and their keyboards: not available here; listed as not run.
- Existing suites keep passing (full set on the final commit).

**Status: delivered Nov 30** (no app or database change: the screen already met V10; this delivery adds its checks).

- Full set on the final code, in Chromium set up as a phone, on the disposable test environment with production's PostgREST (14.5): published 8/8, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45 (AC-12.2's links: checks 12–15), location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, share-update 4/4, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the guard, callback, old-draft recovery and reconcile-guard tests, and the 7 database tests.
- Viewports checked in Chromium only: 320×640, 390×844, 430×932 (phones, touch) and 1280×800 (desktop).
- Not run: `legacy-draft old|new` (drafts unchanged).
- **Real-device validation: pending** (separate from this delivery). iOS Safari and Android Chrome, keyboards, touch dragging, the system share sheet and real connection loss: [phone testing checklist](phone-testing-checklist.md).
- Found, not changed (outside V10): the `unlisted` setting is "Unlisted" in the spec and Finalize but "Invite Only" on the privacy sheet, share sheet, profile and Manage stacks.

### B — Browser and phone Back in the editor (Q8, decided Nov 30)

**Decision (Nov 30): the handoff's proposal.** Back on Build is the same as × Exit; Back on Finalize is the same as ‹ Edit; an open panel or sheet closes first. (Android's back button and gesture, and iPhone Safari's swipe back, are the browser's Back.)

**Trace (Nov 30).** Build and Finalize are one page: moving between them adds no history entry, so Back left the editor from either step, past any open panel or sheet, without Exit's save, toast or Drafts. The app tracks its own history for its Back-style exits (`useBack`, `useLeave` in `AppProviders.tsx`); the editor's departures are `exit()` and the publish/edit success paths (which rewrite the address to the Stack's).

**Design.** While the editor is open (not on the Published screen) one guard history entry sits on top of the editor's own. Back lands on the editor's entry and the editor acts on what's showing, then puts the guard back (unless it left). When the editor leaves by itself (Exit, Published), it first steps back over the guard, so history is as before and the app's own Back logic is unchanged. Exit from Build replaces the editor's entry instead of adding one, so Back from Drafts doesn't return into the editor.

**Checks (written before coding):**

- B-1: Build with content, Back: "Draft saved", Profile › Drafts lists it with everything typed (the latest change too). Back again goes to where you were before the editor (not into it).
- B-2: Build with nothing in it, Back: leaves with no draft, to the screen the editor was opened from (as Exit; Javonie, Dec 31, was the feed). Opened directly: the feed.
- B-3: editing a published Stack, Build: Back is Exit for an edit. With no change it returns to where Edit was opened; with a change: "Changes saved as a draft", back to where Edit was opened, the edit saved (Manage stacks › Drafts lists "Unsaved edits to a published stack"), and the live Stack unchanged.
- B-4: Finalize, Back: Build, with the title, picks and Finalize choices kept and the draft's address in the address bar. Back again exits as B-1.
- B-5: Finalize with the Theme panel open, Back: the panel closes and Finalize stays; a choice made in it is kept. Back again: Build.
- B-6: Build with the Location, Link or Title sheet open, Back: the sheet closes with nothing saved, and Build stays.
- B-7: the conflict dialog: Back is Cancel and keep editing; Couldn't publish (save, draft or edit): Back is Keep editing; Publish status unknown: Back does nothing and the sheet stays.
- B-8: Back while a publish is in flight does nothing; it finishes on the Published screen, with one Stack.
- B-9: Published screen: Back goes to where you were before the editor, as before. After Start another, Back on its empty Build is Exit: the published Stack's page.
- B-10: after a refresh on Finalize, Back still goes to Build; Exit's button behaves as B-1 and B-2.
- Real phones (Android back gesture and button, iPhone swipe back): pending with the phone checklist.

**Status: delivered Nov 30** (app only; no database change).

- The editor keeps one guard entry in the browser's history while it's open; `onBack` acts on what's showing; Exit and Published step back over the guard first; Exit from Build replaces the editor's entry. The reaction runs just after Next.js handles the same Back event (it restores the entry), or Next.js undid the navigation (B-2 failed until then).
- `back.e2e.mjs` 13/13 (B-1 to B-10 and B-7b, the conflict dialog). On the app before this change B-1, B-2 and B-5 failed (Back left to Profile and lost the last typed change). Three first expectations were corrected, not the app: Exit from an edit returns to where Edit was opened (B-3), an empty Build's Exit is the feed (B-9b), and a closed panel stays in the page hidden (B-5).
- Full set on the final code, with production's PostgREST (14.5): back 13/13, published 9/9, edit-publish 14/14, publish-feedback 9/9, publish-checks 18/18, settings-panels 14/14, finalize-preview 12/12, finalize 23/23, picks 45/45, location 11/11, reorder 13/13, drafts 32/32, build-typing 15/15, share-update 4/4, links 9/9, cards 22/22, explore 22/22, sign-in 79/79, the 4 guard and unit tests and the 7 database tests. Build, tsc and eslint (0 errors, 3 earlier warnings).
- Not run: real phones (phone checklist section 7).
- Review fix (PR #83): each refresh turned the guard into another editor entry and added a guard, so after two refreshes Back from Drafts (after Exit) or from the Published screen reopened an old `/drafts/…` editor. Now a refresh keeps the guard it lands on (Next.js keeps custom history fields on a first load), and the editor's own entry holds no Next.js state, so Next.js ignores a Back onto it and only the editor decides; Published gives the entry Next.js's state back with the Stack's address. New checks B-11 (refresh twice, Exit, Back) and B-12 (refresh twice, Publish, Back) failed before the fix (Back landed on `/drafts/…`) and pass now; back 15/15 and published 9/9. The full set wasn't re-run for this fix (focused suites only, as asked).

- **iPhone return fix (Dec 1, after phone testing):** on an iPhone, the first return in an empty pick subheading only turned caps off; a second return moved on. iOS sends that first return as key 229 only. A first fix let every key-229 return through to the input-event path, which broke heading → subheading on the phone (iOS sends 229 and then Enter there; the old code acted on the Enter). Now key 229 is still ignored in a field with text (as before), but in an empty field (no word to finish) it acts as Return, and the same press's own Enter, if one follows within 150 ms, is ignored. New check V2-10c (emulated 229 alone and 229 + Enter, empty and with text) failed on both earlier builds and passes now; build-typing 16/16, picks 45/45, reorder 13/13, back 15/15, drafts 32/32. Not run: real phones.

## Verification and release discipline

- Write the outcome and acceptance checks before editing a slice. Use existing runners where possible, adding a focused regression only for a changed behavior or meaningful failure.
- Run the checks the slice affects. Update earlier e2e entry steps in the same PR when its navigation changes. Keep broader suites for integration boundaries or newly observed failures.
- Record actual commands/results, target environment and gaps. A screenshot of a prototype is visual evidence, not proof of server saving, access checks or publication recovery.
- Keep lint/type checks and a reviewed diff proportional to the change. Do not add future-step helpers, schema, packages or broad refactors.
- Draft/RPC access and server validation remain enforced independently of the UI. Never put service-role secrets in browser code or copy prototype storage into production.
- Use the existing guarded disposable test target for writes. If a migration is required, validate its grants/RLS, existing-data compatibility and rollback. State the exact production rollout order in that implementation PR.
- A slice is complete when its named checks pass and gaps are reported. Update the checklist, keep the next slice pending, and stop.

## Prompt for the first implementation

> Implement V1 only from `docs/create-flow-v4-plan.md`. Read its source reconciliation, the updated Flow 1 in `docs/stack-spec.md`, and handoff `01`, `02` and screenshots 01–02. Trace the current entry routes, draft step mapping, save queue and authentication resume before editing. Deliver the two-step Build entry with title/description and existing pick editor, including old-draft restoration. Preserve content limits, two links, stable IDs, owner-only drafts and publish-status recovery. Update the affected test entry steps and verify V1's acceptance checks through the real flow. Keep later typing, drag, Location and Finalize redesign out of this slice. Report what you reused, what you added, tests run and any unverified device behavior. Review the diff for future-step code and stop when V1 checks pass.

For later work, replace V1 with the named slice and use its prerequisites and checks. Do not implement the entire plan in one PR.
