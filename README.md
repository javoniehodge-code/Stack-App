# Stack

Stack is a mobile-first web app for creating and sharing short, useful lists.

## Party Mode v1 handoff

**Current create/edit work:** [v4 implementation plan](docs/create-flow-v4-plan.md) · [versioned handoff and visuals](project/party-mode/create-flow-v4/README.md) · [overall build plan](docs/party-mode-build-plan.md). Use the create-flow checklist for current delivery and device-validation status.

**Queued next:** [Profile v2 implementation plan](docs/profile-v2-plan.md) · [handoff and visuals](project/party-mode/profile-v2/README.md) · [delivery checklist](docs/profile-v2-checklist.md). Prepare only until current create-flow work, including the Back/history follow-up, is finished and the user names a profile slice.

- [Functional spec](docs/stack-spec.md) is the source of truth for the next version. Follow its agreed decisions and proposed defaults, and keep the remaining open decisions visible.
- [Build handoff](docs/stack-spec.md#build-handoff) covers responsive layouts, design tokens, reusable components, assets, and a worked example.
- [Party Mode design references](project/party-mode/README.md) include the mobile, editor, and desktop prototypes, screenshots, and the app icon pack.
- [Product tenets](docs/product-tenets.md) and the [focused flow guides](docs/user-flows/) support the functional spec.
- [Current web app](web/README.md) documents the implementation and how to run it locally.

The earlier export in `project/`, the transcripts in `chats/`, and the existing `apply-design` workflow describe the previous release. For Party Mode work, follow the new spec even where those materials prescribe different behavior. The prototypes are visual references. Implement the flows in the Next.js app with Supabase-backed data.
