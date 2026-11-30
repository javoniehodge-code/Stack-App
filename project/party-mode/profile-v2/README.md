# Stack profile v2: handoff (Party Mode, Nov 30 2026)

This package describes the **redesigned profile page**: what changed, how it behaves on a phone, how to check it, and how to update the repo docs. It's written for a developer who wasn't in the design discussion. It covers the profile only (owner and visitor views, the ⋯ settings menu, Drafts). The editor that drafts open is covered by the separate create-flow handoff.

## The change in one paragraph

The profile header loses its buttons. **Edit profile, Share profile and every setting move into a ⋯ circle** at the top right, and asks are removed from Stack entirely. Tabs become **Stacks ▾ · Buckets · Saved · Reposts · Drafts ▾ · Connect** (Drafts without a count; Connect replaces the old Connect button). The tab bar shows **‹ / › arrows** when there are more tabs. Every tab uses the same **2-per-row tiles**. Stacks list **up to 3 pinned Public Stacks first, then newest first by date first published**. Stacks and Saved get a **search box past 6 items**; Saved tiles **unsave** with their bookmark. Owners **press and hold** a Stack for Move (pinned only), Pin, Share and Delete, or use **Select** from the ▾ menu to delete several at once. Reorder, the Manage stacks screen and the Feature sheet are gone. **Drafts look like Stacks** and open straight into the editor. Visitors see only Stacks, Buckets and Connect. The bottom navigation is unchanged.

## What's in here

| File | Read it for |
| --- | --- |
| `01-CHANGES.md` | Before vs now, everything removed, all new copy |
| `02-FLOW-AND-RULES.md` | Every screen, menu, gesture and mode; owner and visitor; rules, errors |
| `03-VISUAL-SPEC.md` | Screenshot index, what scrolls vs stays fixed, sizes and styles of every component, where the theme appears, design files |
| `04-ACCEPTANCE-CHECKS.md` | What a tester should be able to do and see on a phone |
| `05-DECISIONS.md` | All Nov 30 decisions, including Q1–Q14. **Nothing is open** |
| `06-TASKS.md` | 13 small tasks (P1–P13), each with a visible outcome, checks and dependencies |
| `07-REPO-DOC-CHANGES.md` | Targeted edits to `docs/stack-spec.md` and the user-flow docs, by section and line (base `origin/main` da41a88) |
| `screenshots/` | 34 phone screenshots (2×) of every state, owner and visitor, plus 4 overview sheets |
| `design/` | `Profile v2 - Party Mode.dc.html` (the prototype source) and `Create Flow Screen Party.dc.html` (the editor drafts open) |
| `reference/LIVING-SPEC-REFERENCE-ONLY.md` | **Reference only.** The design team's living spec, with Flows 8 and 9 already updated. Don't copy it over the repo spec |

## How to use it

1. Read `01`, then `02`. Keep the screenshots open while reading `03`.
2. Skim `05` for the decisions. Every task in `06` can start; follow the Depends on column.
3. Each task is done when its checks in `04` pass on a real phone.
4. Apply `07` to the repo docs (P11), including section D (removing asks).

## Ground rules

- **The bottom navigation must not change.** It's the app's existing component.
- **Unchanged means unchanged:** Edit profile, Edit links, settings screens, Block, Report, delete effects (Flow 2), the Stack page and bucket pages stay as specified.
- **Don't invent behaviour.** If a state isn't in `02`/`03` or the screenshots, it's in `05` or should be added there.
- Prototype: Claude Design canvas › **Profile v2 - Party Mode** (version 1796061601-a206). Its sample data and "opens …" toasts stand in for real screens.
