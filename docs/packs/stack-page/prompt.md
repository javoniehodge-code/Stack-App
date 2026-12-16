# Prompt · Stack page: plain rows, Select to save, swipe, share image

Read `stack-page-spec.md` and look at every picture in `images/white/`. Build it in the app's current look, using the pictures for layout, order and wording.

Start from current `main` on a new branch. Before writing code, re-read the files the spec lists and tell me anything on `main` that differs from what it assumes, including whether the bucket tools pack's "several buckets per pick" change is already in.

Build it as three pull requests, stopping after each for my phone check:

- **PR A · Page and Select.** Sections 1–5 and 7–8: plain rows, no per-pick save buttons, Select in the bar, select mode, the bucket sheet with several buckets, coloured bookmarks, the bookmark sheet, Undo, and removing the old menu. Include the several-buckets database change if it isn't in yet.
- **PR B · Swipe.** Section 6.
- **PR C · Share image.** Section 9.

For each PR: show screenshots next to the matching pictures, list anything in a picture you didn't build and why, run the affected suites, and send the Vercel preview link. Run the full test set once after PR C.
