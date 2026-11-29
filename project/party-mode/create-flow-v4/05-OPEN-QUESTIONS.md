# 05 · Open questions and conflicts

## Decided Nov 29 (supersede all earlier instructions)

| # | Decision |
| --- | --- |
| Q1 | **Editing mirrors creating.** Edit stack opens Build. Finalize then edits the theme, privacy and categories. The only action is **Publish**. **Save / Save changes / Save and share update / Share update are removed**, along with the note sheet, the 7-day cooldown and the "Updated: note" banner/resurfacing. See 02 › 5. |
| Q2 | **2 links per item** plus auto-links, as in the repo spec. |
| Q6 | Published screen: **Share your Stack, Start another stack, Done**. Same after an edit. |
| Q4 | **Option B**: a selected category pill fills with that category's own colour (`CATEGORIES[].color`, as in Explore) with a 1.5px ink outline; unselected pills are cream with a 1.5px `oklch(85% 0.025 95)` outline. Dimmed at 45% once 2 are picked. |

## Still open

The "Proposed" column is a suggestion to speed up the decision, not an agreed answer.

| # | Question / conflict | Why it matters | Proposed |
| --- | --- | --- | --- |
| **Q3** | **Undo for deletions.** The old Edit › Delete had a 5-second Undo. Backspace deletion only removes items that are already empty, so there's no Undo now. Removing a section heading with Backspace (which regroups its items) also has no Undo. | Losing a heading by accident is easy on a phone. | Show "Section removed · Undo" for 5 s after a heading is removed by Backspace. No Undo for empty items. |
| **Q5** | **Is `is_place` still needed?** Location now sets the city from Build, and the place nag was removed. `is_place` is only set by "It's not about a place". | It's a schema field and API parameter (`apply_stack_edit`, `publish_draft`). | Keep the column for compatibility. Set it as in 02 › 1.5. Don't show it anywhere else. |
| **Q7** | **Remix and "Answer with a stack" entries.** How do they look on the new single start screen (prefilled title? caret where?) | Undesigned. | Prefill as today and put the caret at the end of the title. |
| **Q8** | **Browser/OS back** on Build and Finalize, and with a Finalize panel open, isn't designed. | Android back and the browser back are common on the web. | Build → same as Exit; Finalize → ‹ Edit; an open panel or sheet closes first. |
| **Q9** | **Tablet and desktop** for the new Finalize (feed card + settings menu) and Build (drag, Location popover) aren't designed. The repo's Proposed two-column Finalize used the old settings list. | Responsive layout for web. | Desktop: the card centred (max 680 px) with the settings bar under it. The panel opens as a popover above the bar. Drag gets a hover handle. Needs a design pass. |
| **Q10** | **The "See all N picks" threshold (3)** matches the feed card. Should the preview follow the real feed's rule if that changes? | Consistency. | Use the same constant as the feed card. |
| **Q11** | **Stale test example.** The repo's Flow 1 test example still expects "Place = Yes, blank city → no publish". That contradicts Nov 27 and this design. | The test would fail. | Replace it with the tests in 04. |
| **Q12** | **Theme picker hint text** ("Suggested from your title. Tap to change." / "You picked this theme.") was dropped in the compact two-row picker. | Minor. | Leave it out. The suggestion still applies silently. |
| **Q13** | **The preview card during long titles or many tags.** The prototype isn't verified with 60-character titles plus 3 tags on every item. | Layout robustness. | Let the title wrap and the tags wrap, with no truncation. |


## Q4 background (decided: B)

See `screenshots/q4-category-colour-options.png`.

**Where this shows:** only inside Finalize › Category, on the pills you've selected (up to 2). Everything else about the panel is agreed: compact, text-only, two sideways rows.

**Option A: yellow (the earlier prototype).** Every selected pill turns the same Party Mode yellow, the colour used for every "on" state in the app (the open Theme/Privacy/Category tab, the active nav item).
- For: one consistent "selected" colour. It's obvious at a glance which two are picked, and it never competes with the theme colours just above in the Theme menu.
- Against: it throws away the colour each category already has elsewhere in the app.

**Option B: the category's own colour (the repo's current picker).** Food & Drink turns orange, Travel & Places turns mint, and so on. Unselected pills are cream with a light outline.
- For: it's what the code does today (`.catChip` with `CATEGORIES[].color`), so it's the literal "existing category selector". It matches Explore, where each category card already wears that colour, so picking "Food & Drink" here looks like the Food & Drink card people browse.
- Against: the 12 category colours are the **same family as the 6 theme colours** (Food & Drink's orange is the "Orange" theme, Home & Living's is the "Gold" theme). In Finalize, a picked category can look like a theme choice, and two picked categories show two unrelated colours next to the yellow active tab.

**Decision (Nov 29): B.** The prototype now uses it (screenshot #21).
