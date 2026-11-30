@AGENTS.md

For Party Mode work, read [the functional spec](../docs/stack-spec.md) and [design references](../project/party-mode/README.md). The older app behavior and design-sync instructions are historical for this release.

For the Nov 29 create/edit redesign, read [the v4 plan](../docs/create-flow-v4-plan.md) and its source reconciliation before changing the editor. Start with the named slice only. The versioned v4 handoff supersedes the older create prototype in that scope. Keep the latest fixed bottom-navigation behavior from PR #68.

Profile v2 is queued after current create-flow work, including the final Back/history fix. Read [the Profile v2 plan](../docs/profile-v2-plan.md), [integration decisions](../project/party-mode/profile-v2/INTEGRATION.md) and [checklist](../docs/profile-v2-checklist.md) before the user-named profile slice. The handoff retires Asks everywhere, Featured and Manage stacks, supplies up to three Public profile pins, and defines owner/visitor flows. Do not start it automatically. Preserve the final create-flow implementation; prototype editor HTML is reference only.
