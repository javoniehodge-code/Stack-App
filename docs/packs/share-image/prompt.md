# Prompt · The Stack share image

Read `share-image-spec.md` and look at every picture in `images/white/` and `images/black/`. This replaces the current Stack share image (the canvas drawing in `web/src/components/ShareImages.ts`).

Start from current `main` on a new branch. Before writing code, tell me how the share image is drawn today and anything that differs from what the spec assumes.

Build it in one pull request:

- Draw the image exactly as the spec says: sizes, colours, fonts, spacing, and the page rules.
- Follow the person's look (white or black).
- Keep sharing and saving working as they do today; only the image changes.

When done, show me side-by-side screenshots of your images next to `images/white/01–04` and `images/black/01–04` at the same size, plus one long Stack (15 picks with notes and tags) to show pagination. List anything that doesn't match and why. Run the affected suites and send the Vercel preview link.
