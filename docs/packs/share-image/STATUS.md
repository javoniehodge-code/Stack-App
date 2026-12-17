# Share image pack: status

- Dec 17, one PR: the dense Stack share image (`ShareImageMeasure.tsx` lays it out, `ShareImages.ts` places and paints it). Matches the pack's 8 pictures within 1 pt; `e2e/share-image-pack.e2e.mjs` (test page `/dev/share-image`, `CARD_HARNESS=1`) and `e2e/stack-share-image.e2e.mjs`, light and dark.
- Decisions (Javonie, Dec 17): bullets get a dot in the number column, paragraphs and bold lines no marker; dated picks always show their number, only the time under a day section (a section where every pick is dated on one day), otherwise "Sat · 1:00 PM"; the creator's photo when they have one; "📍 City" stays in the kicker; links blue.
- Where the pictures and the spec differ, the pictures win: 12 under the divider to the first label (11 to a first pick without sections), 9.5 between picks, 7.5 above tags, 17.5-tall tag pills, pick numbers nudged 1.5, later pages' tile 1 lower, the page number on other pages 22.5 above the bottom.
