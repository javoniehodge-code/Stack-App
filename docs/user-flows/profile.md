# Profile v2 owner and visitor flows

**Built Dec 1–3 (P1–P10).** [The implementation plan](../profile-v2-plan.md) and [integration notes](../../project/party-mode/profile-v2/INTEGRATION.md) govern delivery. [Flow 8 of the functional spec](../stack-spec.md#flow-8-profiles-remix-and-settings) is the target behavior. The [screenshots and visual spec](../../project/party-mode/profile-v2/03-VISUAL-SPEC.md) define how each outcome looks.

## Owner

Open Profile to the Public Stacks list. Header contains profile identity, counts (only when the owner shows them; off by default) and bio. ⋯ opens Edit profile, Share profile, Account and sign-in, the remix and counts switches, Blocked accounts and Log out. Every visible menu action works; Notifications, Help and Terms wait for real destinations.

Owner tabs are Stacks ▾, Buckets (the bucket tiles, 3 per row, with New bucket last; Dec 4), Saved, Reposts, Drafts ▾ and Connect. A visitor sees Stacks, Buckets (only when the person has Public buckets) and Connect. Side arrows reveal overflow; selecting a tab brings it into view and ends Select/Move. Drafts has no count. Connect shows actual profile links and Edit links; an empty owner Connect says No links yet.

Stacks and Drafts remember list/grid separately per device. Shared tile visuals apply to Stacks, drafts, Saved and Reposts. Saved bookmark unsaves without opening. Repost notes remain stored for their other uses but are omitted on profile tiles.

## Pins and ordering

Up to three Public Stacks are pinned at the top, in persisted pin order. New pins append. Others sort by first-published date newest first, with a deterministic tie-breaker; later edits do not reorder them. Existing eligible featured Stack becomes pin 1; Feature caption and full-profile manual ordering retire.

Hold/right-click/keyboard More actions opens Move (pinned only), Pin to top/Unpin (Public only), Share and confirmed Delete. Move changes only the pin group. Making a pin Private/Invite Only or deleting it removes the pin atomically. These are profile-level pins.

## Search and Select

Search appears on owner Stacks/Saved when the current unfiltered list contains more than six items, matches title/pick text and clears on tab switch. Visitors have no search. Selecting Stacks or drafts offers check circles and Select all/Deselect all, then confirmed Delete N.

**Confirmed at integration:** Delete temporarily replaces bottom navigation during Select. Search-active Select all selects matching IDs only, including below the fold. Without a query, it selects the current visibility list. Other lists and nonmatching records are excluded. Deletion submits the confirmed set in a single owner-authorized, all-or-nothing transaction. Failure retains selection and existing content.

## Draft entry and return

Draft tiles include new drafts and unsaved edits to published Stacks, all with a Draft badge and edited time. A deliberate profile tap opens Build using the same draft ID/content and edit base version. Direct-link/refresh recovery continues to use the saved editor step. Exit from that profile entry returns to Profile Drafts. Removing an edit draft preserves its live Stack.

Manage stacks is retired (P10, Dec 3): an edit's Exit returns to the Stack page (or, opened directly, to the Stack's page or Profile › Drafts), and old `/settings/stacks` links open the matching profile list. The create flow's browser-Back, autosave, conflict, publish/status and stable-link behavior is unchanged.

## Visitors

Signed-out and other signed-in viewers see the owner's Dec 3 visitor view: Back and ⋯, the name with a pink Follow pill, Public Stacks/pins only, the Public Stack count and follow counts when shown, and the tabs Stacks and Connect (No links yet when empty). ⋯ offers Share profile and Block; Report comes with its own step. Follow resumes through existing sign-in. No Saved, Drafts, visitor Reposts tab, owner actions, visibility dropdown or search.

Keep `unlisted` as the stored value and use Invite Only on screen, with anyone-with-the-link wording. This handoff adds no invitation access system. Bilateral blocks, metadata, share images and direct data access must enforce the same permissions as the visible screen.

## Asks removed

Asks are retired throughout Stack, including Ask/answer records, cards, creation entry, private-answer warning, Activity type and notification preference. Trace current main before implementation. The integration baseline has no such app feature/schema, so documentation removal may be the entire required change. Archived prototypes and historical migrations are retained as history.
