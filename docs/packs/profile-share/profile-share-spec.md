# Profile share image and the one-view share sheet

Written against `main` at `984bcb8`; **`main` has changed since (Stacks look different now). Re-check on current `main` first.** Relevant code: `web/src/components/ProfileShare.tsx` (+ `.module.css`), `Share.tsx`, `ShareSheet.module.css`, `ShareImages.ts`.

## Do not touch Stacks

- **Don't change how Stacks look anywhere**: not the Stack page, the feed cards, or the Stack share images. Whatever is on `main` today stays exactly as it is.
- The only Stack-related change is the share sheet's frame (section 2): the tabs go and the buttons change. The Stack images inside it stay as they are on `main`.
- If a change here would alter anything a Stack shows, stop and tell me.

## Pictures

| File | What it shows |
|---|---|
| `01-profile-share-image` | The new profile share image, 1080 × 1920. |
| `02-share-sheet` | Share profile: one view, three buttons at the bottom. |
| `03-share-sheet-link-copied` | The same, right after tapping Copy link. |

## 1 · Profile share image (01)

It should look like the profile page. Drawn at 405 × 720 and saved at 1080 × 1920 (× 2.6667). DM Sans. White background.

From the top:

| Part | Spec |
|---|---|
| Strip | 6px, pink `#e0257f`, full width. |
| Padding | 18 sides, 18 top. Everything centred down to the counts. |
| Photo | 74 round with a 3px pink ring (photo 62 inside). No photo → initials 24 / 800 on a colour, as the app does today. |
| Name | 23 / 800, letter-spacing −0.02em, 8 below the photo. |
| Handle line | `@handle · Location`, 12.5, `#6e6680`. No location → just `@handle`. |
| Bio | 12.5, `#4a4358`, line height 1.45, **2 lines max**, then "…". No bio → skip it. |
| Counts box | 12 below. Stacks / Followers / Following in 3 equal parts, 1px border `rgba(27,22,38,.10)`, radius 16. Number 16 / 800, label 10.5 `#6e6680`. **Follows the creator's hide-counts setting, like the page:** counts hidden → no box. (Today the image always shows the Stack count; this changes that.) |
| Buttons | 10 below. **Follow** (pink fill, white text) and **Connect** (light grey fill `rgba(27,22,38,.06)`), side by side, equal, 36 tall, fully round, 13 / 700, gap 8. They're drawn, not tappable. |
| "STACKS" label | 14 above, 8 below, left aligned, 10 / 700, letter-spacing 0.08em, `#6e6680`. |
| Grid | **2 across**, gap 8, like the profile's Stacks grid. |
| Each tile | 92 tall, 1px border, radius 16. Colour strip 4 on top (the Stack's colour). Emoji tile 28 (radius 8, the Stack's colour), 8 from top, 10 from left. Title 13 / 700, 1 line, "…". Under it `N picks · Category`, 10.5, `#6e6680`. Pinned → "📌 Pinned" chip at top right (9 / 700, light grey). |
| Which Stacks | Public only, in profile order, pinned first. **Up to 6.** |
| More | More than 6 → "+ N more", 12 / 700, `#4a4358`, centred, 10 below the grid. 6 or fewer → nothing. |
| Fewer than 6 | The grid ends where the Stacks end; white space below is fine. No public Stacks → "No Stacks yet" in place of the grid. |
| Tagline | Pinned 22 from the bottom, centred: dark pill (34 tall, `#17131f`) "See them all at **{site}/{handle}**", the address in light pink `#ff7ab5`. Use the same site address the app uses today (`TAGLINE` in `ShareImages.ts`); don't change the domain here. |

Privacy: only public Stacks; never drafts, Private or Invite Only.

## 2 · Share sheet: one view, three buttons (02, 03)

The share sheet is the same for a profile, a Stack and a bucket. Only the frame changes:

- **Remove the tabs** at the top (📸 Image / 🔗 Link) and the link-page preview frame inside the sheet. (The signed-out link page itself stays; it's just no longer previewed here.)
- **Top:** ✕ on the left, the title centred ("Share profile", "Share Stack", "Share bucket"), as today.
- **Middle:** the share image, large, with a soft shadow and rounded corners (22). A Stack with several pages keeps however it pages on `main` today.
- **Bottom: three buttons**, side by side, equal width:

| Button | Look | Does |
|---|---|---|
| **Share** | Dark fill `#17131f`, white icon and text | System share with the image file (and the link as text where the system allows). Same helper as today (`systemShare`). |
| **Save image** | Light grey fill `rgba(27,22,38,.06)` | Saves the PNG (`saveImageFile`). Toast "Image saved". |
| **Copy link** | Light grey fill | Copies the link. Toast **"✓ Link copied"** (03). |

- Each button: 68 tall, radius 20, icon 22 (stroke 2) on top, label 13 / 700 under it, 5 between. Gap 10 between buttons, 16 from the sides, 30 from the bottom.
- Icons: Share = box with an up arrow; Save image = down arrow onto a line; Copy link = link.
- **After Copy link (03):** a dark pill toast "✓ Link copied" appears centred just above the buttons, then fades after about 2 seconds. The buttons don't change.
- Errors use today's messages.
- Private bucket: Copy link and Share say what they say today for a private bucket; Save image still works.

## 3 · Checks

- Profile with: 0, 3, 6 and 14 public Stacks; pinned Stacks; no bio; long bio; no location; no photo; counts hidden.
- Save image downloads 1080 × 1920; Copy link copies and shows the toast; Share opens the system sheet.
- Open Share on a Stack and a bucket: no tabs, three buttons, **the Stack image looks exactly like it does on `main` now**.
