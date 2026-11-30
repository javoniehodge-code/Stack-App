# Profile v2 owner and visitor flows

**Queued after current create-flow work.** [The implementation plan](../profile-v2-plan.md) and [integration notes](../../project/party-mode/profile-v2/INTEGRATION.md) govern delivery. [Flow 8 of the functional spec](../stack-spec.md#flow-8-profiles-remix-and-settings) is the target behavior. The [screenshots and visual spec](../../project/party-mode/profile-v2/03-VISUAL-SPEC.md) define how each outcome looks.

## Owner

Open Profile to the Public Stacks list. Header contains profile identity, counts and bio. ⋯ opens Edit profile, Share profile, account/notification settings, remix permission, blocked accounts, support and logout. Reuse existing working destinations and build the missing prerequisites identified in the plan. Every visible menu action must work.

Owner tabs are Stacks ▾, Buckets, Saved, Reposts, Drafts ▾ and Connect. Side arrows reveal overflow; selecting a tab brings it into view and ends Select/Move. Drafts has no count. Connect shows actual profile links and Edit links; an empty owner Connect says No links yet.

Stacks and Drafts remember list/grid separately per device. Shared tile visuals apply to Stacks, drafts, Saved, Reposts and real Buckets. Saved bookmark unsaves without opening. Repost notes remain stored for their other uses but are omitted on profile tiles.

## Pins and ordering

Up to three Public Stacks are pinned at the top, in persisted pin order. New pins append. Others sort by first-published date newest first, with a deterministic tie-breaker; later edits do not reorder them. Existing eligible featured Stack becomes pin 1; Feature caption and full-profile manual ordering retire.

Hold/right-click/keyboard More actions opens Move (pinned only), Pin to top/Unpin (Public only), Share and confirmed Delete. Move changes only the pin group. Making a pin Private/Invite Only or deleting it removes the pin atomically. These are profile-level pins, distinct from saved picks in buckets.

## Search and Select

Search appears on owner Stacks/Saved when the current unfiltered list contains more than six items, matches title/pick text and clears on tab switch. Visitors have no search. Selecting Stacks or drafts offers check circles and Select all/Deselect all, then confirmed Delete N.

**Confirmed at integration:** Delete temporarily replaces bottom navigation during Select. Search-active Select all selects matching IDs only, including below the fold. Without a query, it selects the current visibility list. Other lists and nonmatching records are excluded. Deletion submits the confirmed set in a single owner-authorized, all-or-nothing transaction. Failure retains selection and existing content.

## Draft entry and return

Draft tiles include new drafts and unsaved edits to published Stacks, all with a Draft badge and edited time. A deliberate profile tap opens Build using the same draft ID/content and edit base version. Direct-link/refresh recovery continues to use the saved editor step. Exit from that profile entry returns to Profile Drafts. Removing an edit draft preserves its live Stack.

Manage stacks is retired only after the replacement paths work. Update editor fallbacks and existing bookmarks to the profile before removing the old screen. Preserve the create flow's final browser-Back, autosave, conflict, publish/status and stable-link behavior.

## Visitors

Signed-out and other signed-in viewers see Public Stacks/pins only, Public Stack count, permitted follow counts, eligible Public Buckets and Connect when links exist. ⋯ offers Share profile, Block and Report. Follow resumes through existing sign-in. No Saved, Drafts, visitor Reposts tab, owner actions, visibility dropdown or search.

Keep `unlisted` as the stored value and use Invite Only on screen, with anyone-with-the-link wording. This handoff adds no invitation access system. Bilateral blocks, metadata, share images and direct data access must enforce the same permissions as the visible screen.

## Asks removed

Asks are retired throughout Stack, including Ask/answer records, cards, creation entry, private-answer warning, Activity type and notification preference. Trace current main before implementation. The integration baseline has no such app feature/schema, so documentation removal may be the entire required change. Archived prototypes and historical migrations are retained as history.
