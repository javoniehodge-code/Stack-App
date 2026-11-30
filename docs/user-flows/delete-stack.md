# Delete a Stack or draft

[Functional spec — Flow 2](../stack-spec.md#delete) defines removal for Party Mode.

## Published Stack

1. The owner opens the Stack settings sheet from the visibility pill on Stack detail. Profile v2 also adds press and hold › Delete stack and Select stacks › Delete N, each confirmed.
2. **Delete stack** changes to **Tap again to delete**. The second tap submits the deletion. Leaving the sheet before confirming leaves the Stack in place.
3. After server success, show **Stack deleted** and return to the previous screen if deletion started from Stack detail.

The Stack disappears from the profile (including profile pins), feeds, search, Saved and Reposts. Its old URL shows the same unavailable state used for inaccessible content. Comments and reposts can no longer expose the Stack. Other users' pins keep their last pick text and done state, without a Stack to open.

## Draft

In Profile v2, the owner deletes a draft in Profile › Drafts using press and hold › Delete draft or Select drafts › Delete N, after confirmation. Bulk deletion is all-or-nothing. Removing an edit draft leaves the live Stack and its URL intact.

## Checks

- Enforce ownership at the server. Treat retries as idempotent and avoid partial deletion. If deletion fails, preserve the current state and offer retry.
- Verify a stale tab can't restore or overwrite a deleted Stack by saving, publishing, or refreshing.
- Verify a user's other Stacks and unrelated drafts are unaffected.

Profile v2 is queued in [its plan](../profile-v2-plan.md). Preserve existing deletion paths until the replacement actions work. Select all is scoped to the current visibility list and, when searching, matching results only (including below the fold).
