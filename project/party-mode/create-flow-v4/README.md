# Stack create flow: handoff (Party Mode, Nov 29 2026, v4)

**v3 decisions (supersede everything earlier):** editing a Stack mirrors creating (Build → Finalize → **Publish**), and **Share update / Save changes are removed**; **2 links per item** (repo rule); the Published screen offers **Share your Stack, Start another stack, Done**; a selected category takes **its own colour** (Q4 = B).

This package describes the **redesigned "create a Stack" flow**: what changed, how it should behave on a phone, how to check it, and how to update the repo docs. It's written for a developer who wasn't in the design discussion. It covers the create flow only (Build, Finalize, publish, and the editor when editing an existing Stack). Outside it, the only knock-on change is the removal of Share update (its banner and feed resurfacing).

## The change in one paragraph

Creating a Stack is now **two screens instead of four**. **Build** opens immediately with the cursor in the title. Title, description and items are on one screen. The keyboard works like Apple Notes: return goes heading → subheading → next item, return on a blank item closes it, and backspace removes blank items. A **Location** button sets the Stack's city. Items and sections are reordered by **press-and-hold drag**, and there is no Edit menu or trash. **Finalize** shows the Stack **as its feed card** (the theme appears only on the card's band), which expands in place. Theme, Privacy and Category live in a three-tab menu that rises out of a bar under the card. **‹ Edit** and **Publish** sit where Build's Finalize button is. Problems no longer show a red box; Publish fades and explains the first problem. **Editing a published Stack is the same two screens and ends with Publish.**

## What's in here

| File | Read it for |
| --- | --- |
| `01-CHANGES.md` | Before vs now, everything removed or replaced, new copy |
| `02-FLOW-AND-RULES.md` | Every screen, button, key, transition and Back action; required/optional, limits, saving, errors; editing an existing Stack |
| `03-VISUAL-SPEC.md` | Screenshot index, what scrolls vs stays fixed, spacing and sizes, motion, **where the theme appears**, design files |
| `04-ACCEPTANCE-CHECKS.md` | What a tester should be able to do and see on a phone |
| `05-OPEN-QUESTIONS.md` | Decisions Q1, Q2, Q4, Q6, then 9 open items (none block starting work) |
| `06-TASKS.md` | 14 small tasks, each with a visible outcome, its checks and dependencies |
| `07-REPO-DOC-CHANGES.md` | Targeted edits to `docs/stack-spec.md`, `docs/user-flows/create-stack.md`, `edit-stack.md`, `stack-visibility.md` and `create-flow-checklist.md`, with section references (base `origin/main` 9815dff) |
| `screenshots/` | 35 phone screenshots (2×) of every changed screen and state (including edit mode and the Published screen), `overview-build.png`, `overview-finalize.png`, and the Q4 comparison |
| `design/` | Prototype source: `Create Flow Screen Party.dc.html` (the create flow) and `Stack App - Party Mode.dc.html` (host app). Claude Design canvas files; read them for exact styles, copy and logic |
| `reference/LIVING-SPEC-REFERENCE-ONLY.md` | **Reference only.** The design team's full living spec export. Don't copy it over the repo spec; see its banner |

## How to use it

1. Read `01` then `02` (about 15 minutes). Skim `03` with the screenshots open.
2. Everything can start now. The open items in `05` affect edge cases only.
3. Pick tasks from `06` in order. Each one is done when its checks in `04` pass on a real phone.
4. Update the repo docs with `07` (task T12). Mark the **[waits on Qn]** items once those questions are answered.

## Ground rules

- **Unchanged means unchanged.** Content limits, tags, links (2 per item, auto-links), autosave/drafts, the title sheet, the publish-failure and conflict sheets, visibility effects, the "Updated" label rule and server checks all stay as in the repo spec.
- **Don't invent behaviour.** If a state isn't in `02`/`03` or the screenshots, it's either listed in `05` or should be added there.
- Prototype: Claude Design canvas, create-flow version `1795987351-ff8a` (https://claude.ai/artifact/TV3bvj6MtWdXPp81GccJVD, owner access).
