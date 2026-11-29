# Edit a published Stack

[Functional spec — Flow 2](../stack-spec.md#flow-2-change-a-published-stack-edit-visibility-delete) controls editing, visibility and deletion. The [v4 plan](../create-flow-v4-plan.md) tracks the two-screen redesign.

- The owner opens **Edit stack** from the visibility pill on Stack detail or in Manage stacks. Editing mirrors creation: existing content opens at **Build**, then **Finalize** (theme, privacy, categories), then **Publish**. All creation tools and limits apply. A saved edit draft can be reopened from either Drafts tab.
- **Publish** validates like creation and atomically replaces the live Stack on its existing link, then shows Share your Stack, Start another stack and Done. The Stack keeps its existing feed and profile position. Only title, description or pick changes mark it Updated. The Share update controls, note sheet, cooldown and banners are removed.
- Exiting with changes keeps an owner-only edit draft and leaves the live version as it was. Refresh restores the saved draft.
- Existing Stacks still display under the legacy content rules until edited. The editor converts legacy paragraph and bold lines into bulleted picks and flags content that must be corrected before publishing, as proposed in the spec.

## Identity and errors

- The Stack ID, first-publish slug, social activity and references to surviving pick IDs persist through edits and reorder. Pins for removed picks keep their text snapshot and lose the link to the pick.
- Failed saves keep edits available for retry. If another device updated the Stack since editing began, show the conflict dialog and replace the newer version only after explicit confirmation.
- Verify an unauthorized user or a stale editor for a deleted Stack cannot publish changes. See [Delete a Stack or draft](delete-stack.md).
