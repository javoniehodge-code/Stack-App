# Profile share pack: status (Dec 22)

Built in one PR. Javonie's answers (Dec 22) on where the pack and the app differ:

- The gold Tundra logo sits top right on the profile image, as on the Stack images (the pack's picture has none).
- The profile image and the share sheet follow white / black like every other share image; white matches the pack.
- No location yet, so the line under the name is `@handle`.
- An Invite Only Stack's note ("only people with this link can open the page") stays, above the buttons.
- The pill's address is `tundra-app.com/{handle}` (`TAGLINE.site`), not `www.`.

Other choices:

- The picture wins over the spec where they differ by a few pixels (the photo sits 4 lower; handle and bio spacing).
- Initials without a photo use the app's avatar colours (dark circle), as the spec says ("as the app does today").
- A two-line bio leaves room for only two rows of Stacks above the pill: then 4 Stacks and "+ N more".
- A Stack or list with several images: "Save images" (one label, so the three buttons fit at 320 px).
- Share sends the images with the link as text where the system takes both, the images alone where it takes only
  files, the link alone where it can't share files, and downloads them where it can't share at all.
- Javonie, Dec 22 (after the first preview): no top row (no ✕, no "Share profile" title; both stay for screen readers
  only), the image takes that space (a single image as wide as the screen less 16 a side), and tapping anywhere but
  the image or the buttons closes the sheet; Back and Escape too.

Tests: `e2e/profile-share.e2e.mjs` (test page `/dev/profile-share`, `CARD_HARNESS=1`, no database) and
`e2e/share-image-pack.e2e.mjs` (Stack images; saved PNGs pixel-identical to `main`'s). `sharing`, `share-images`,
`published` and `stack-page` were updated for the one view. `share-link-page` S-16/S-17/S-21 checked the Link tab's
preview frame, which is gone by design.
