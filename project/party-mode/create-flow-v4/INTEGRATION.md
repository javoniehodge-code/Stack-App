# Repository integration for create flow v4

Imported Nov 29, 2026 from `stack-create-flow-handoff-v4.zip` in Downloads, compared with `main` at `9815dff` (PR #68). The supplied files remain unchanged. `source-manifest.json` records their byte counts and SHA-256 hashes.

The repository [implementation plan](../../../docs/create-flow-v4-plan.md) gives the active task order, current-code map, acceptance checks, source conflicts and open decisions. Its V1–V10 slices replace the ordering in the supplied `06-TASKS.md`. Task T12's documentation work is prepared in this handoff PR; test changes belong with implementation slices.

The supplied `07-REPO-DOC-CHANGES.md` was applied selectively to the repo spec and focused guides. The full `reference/LIVING-SPEC-REFERENCE-ONLY.md` was not copied over the repo spec. Keep repository decisions outside the create/edit change scope.

The design's two-link and failure-state discrepancies, preview cutoff and edit ordering are reconciled in the plan. Its proposed answers remain proposals. The source HTML contains prototype storage, simulated network and unused Share update paths. Read it for layout and interactions, then implement the real authenticated app flow using the existing Next.js/Supabase code.

Start with V1 only. No application code, schema or production data changes are included in this documentation integration.
