# Prompt · Sharing profiles and buckets

Read `sharing-spec.md` and look at every picture in `images/white/`. This is separate from the plain-look work: build it in the app's current look, using the pictures for layout, content and wording only.

Start from current `main` on a new branch. Before writing code, re-read the files the spec lists and tell me anything on `main` that differs from what it assumes.

Build it as three pull requests, stopping after each for my phone check:

- **PR A · Signed-out pages.** Sections 4 and 5: the profile and bucket pages for signed-out visitors and for `?preview=link`, including the Open Graph title (images come in PR B and C).
- **PR B · Profile sharing.** Sections 1 and 2 for profiles: the share screen with Image and Link tabs, the new profile image, and the profile page's Open Graph image.
- **PR C · Bucket sharing.** Sections 1 and 3 for buckets: share entry points, the share screen, the bucket image (with pages), the private-bucket message, and the bucket page's Open Graph image.

For each PR: show screenshots next to the matching pictures, list anything in a picture you didn't build and why, run the affected suites, and send the Vercel preview link. Run the full test set once after PR C.
