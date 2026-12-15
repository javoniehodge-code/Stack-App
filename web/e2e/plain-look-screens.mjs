// The screens and sheets the plain look baseline photographs (docs/plain-look-checklist.md), one picture each, named
// <name>.png. plain-look-shots.e2e.mjs must take every one and no other; plain-look-compare.mjs refuses a folder that
// is missing one or holds an extra. Add a screen here, in the runner and in the checklist together.
export const SCREENS = [
  // Signed out
  "out-01-feed", "out-02-explore", "out-03-stack", "out-04-profile", "out-05-sign-in-sheet", "out-06-sign-in-email",
  // Signed in
  "01-feed-for-you", "01b-feed-following", "01c-feed-scrolled", "02-explore", "02b-explore-search",
  "04-stack-dates", "05-stack-dates-scrolled", "23-stack-no-dates", "18-comments", "feed-comments", "19-repost-sheet", "share-sheet",
  "stack-own-more-sheet", "bucket-choose-sheet", "21-remixed-stack", "11-inbox", "03-profile", "03b-profile-scrolled",
  "profile-menu", "12-edit-profile", "photo-menu", "edit-links", "profile-tab-buckets", "profile-tab-drafts", "profile-tab-saved",
  "profile-tab-reposts", "13-bucket-open", "22-profile-other-user", "follow-list", "09-editor-new",
  "08-editor-pick-open", "editor-date-panel", "editor-date-time", "editor-tags-panel", "editor-tag-chips", "10-finalize", "settings", "settings-account", "settings-blocked",
  "settings-stacks",
];
