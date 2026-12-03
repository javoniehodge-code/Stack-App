/** Set when leaving an edit with its changes kept as a draft; Manage stacks then opens on Drafts and reloads. */
export const SHOW_DRAFTS = "stack:manage-show-drafts";

/** Set when the editor keeps changes as a draft somewhere other than Profile (P8): the profile shown from the browser's
 *  copy (Back) would miss it, so Profile reloads its lists once when it next opens. */
export const PROFILE_STALE = "stack:profile-stale";
