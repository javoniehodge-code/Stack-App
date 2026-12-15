# Sharing profiles and buckets: how it works

Written against `main` at `984bcb8`. Re-check on current `main` before starting. Relevant files: `web/src/components/Share.tsx` (the Stack share sheet: Images and Link tabs, `?preview=link` frame), `ShareSheet.module.css`, `ShareImages.ts`, `ShareCard.tsx`, `web/src/components/ProfileShare.tsx` (today's profile share: one card, Copy, Share, Save image, Block), `web/src/app/[handle]/page.tsx`, `web/src/app/u/[handle]/UserScreen.tsx`, `web/src/app/[handle]/buckets/[slug]/page.tsx` and `BucketScreen.tsx` (buckets have no share today).

## The idea

Stacks already share well: a share image, and a Link tab that shows exactly what someone opening the link will see. Profiles and buckets get the same two things, built on the same share sheet so all three feel alike.

## Pictures

| # | File | What it shows |
|---|---|---|
| 01 | `01-profile-share-image` | The profile share image. |
| 02 | `02-profile-share-sheet-image` | Share profile, Image tab. |
| 03 | `03-profile-share-sheet-link` | Share profile, Link tab. |
| 04 | `04-profile-link-page` | What the profile link opens for someone signed out. |
| 05 | `05-bucket-share-image` | The bucket share image. |
| 06 | `06-bucket-share-sheet-image` | Share bucket, Image tab. |
| 07 | `07-bucket-share-sheet-link` | Share bucket, Link tab. |
| 08 | `08-bucket-link-page` | What the bucket link opens for someone signed out. |

## 1 · The share screen (02, 03, 06, 07)

Reuse the Stack share sheet's structure. Title "Share profile" or "Share bucket", a ✕ to close, and two tabs: **📸 Image** and **🔗 Link**. It opens on Image.

- **Image tab:** the image, large, then two buttons: **Save image** and **Share…** (system share with the image file). Same save and share helpers as Stacks (`saveImageFile`, `systemShare`).
- **Link tab:** a framed preview of the link page, loaded live from the real page with `?preview=link` so it always matches what a signed-out visitor sees (same approach as Stacks). Under it, the address in blue, underlined, with a link icon and a **Copy** button; long addresses end in "…". Then one button: **Share link…**.
- Toasts as today: "Link copied", "Image saved", and the existing error messages.

**Profile:** opened from the share icon at the top of a profile, yours or someone else's. The visitor-only Block row from today's sheet stays, below the buttons.

**Bucket:** opened from Share in the bucket's ⋯ menu (owner) and from a share icon at the top of a bucket a visitor can open.

**Private bucket:** the Link tab shows the preview dimmed with "This bucket is private. Make it Public or Invite Only to share a link." and a button that opens its visibility setting. The Image tab still works.

## 2 · Profile share image (01)

Portrait 9:16 (1080 × 1920 when saved), drawn on a canvas like today's `renderProfileCard`.

- Thin pink strip across the top.
- A card with: profile photo (initials if none) in a pink ring; name; `@handle · N Stacks`.
- "MY STACKS" label, then the **first four public Stacks in the same order as the profile (pinned first)**, each as a row: a 5px strip and emoji tile in the Stack's colour, title, and `N picks · category`, with a › on the right.
- "+ N more" when they have more than four; nothing when they have four or fewer. With no public Stacks, the list is replaced by "No Stacks yet".
- Under the card: a dark pill, "See them all at stack.app/{handle}" (the address in pink).
- **The Stack count always shows on the image, even when the creator hides counts on their profile** (owner decision, Dec 15).
- Long titles end in "…" on one line.

## 3 · Bucket share image (05)

Portrait 9:16, same canvas approach.

- Thin strip across the top in the bucket's colour.
- Card header: emoji tile in the bucket's colour; "{FIRST NAME}'S BUCKET LIST"; the bucket name; and on the right a small ring showing done / total ("3/7", "DONE"), filled in the bucket's colour.
- **"STILL TO DO · N"**: each item with an empty round check, the heading, and the note on a second line if there is one.
- **"DONE · N"** below it: each done item as a **solid pill in the bucket's colour** with a dark round check, the heading in dark ink, and the date it was done on the right (from `done_at`, "Dec 3"). **Never struck through.** The point is that viewers can see what the person actually did.
- Under the card: "Make your own bucket list at stack.app".
- When it doesn't fit, split into pages like Stack images (1 / 2, 2 / 2): to-do first, then done; the header repeats on each page. With nothing done, there is no Done section; with everything done, no To do section.
- Items typed by hand (bucket tools pack) show like any other item.

## 4 · Profile link page, signed out (04)

What `stack.app/{handle}` shows to someone not signed in, and what the Link tab previews.

- Top bar: the logo on the left, **Sign in** on the right. No app bottom bar.
- Profile photo, name, `@handle · location`, bio.
- Counts row (Stacks, Followers, Following), **following the creator's hide-counts setting** (unlike the image).
- **Follow** (asks to sign in, then follows and comes back) and **Connect** (their links, as the Connect tab does today).
- A switch: **Stacks** and **Buckets** (Buckets only when they have Public buckets).
- Stacks as a two-column grid, pinned first, each tile with its colour strip, emoji, title and `N picks · category`; "📌 Pinned" on the pinned one.
- A floating bar at the bottom: "**Make your own Stacks** on Stack" with a **Join free** button that starts sign up.
- Signed-in visitors see the normal app version of the profile; only signed-out visitors and `?preview=link` get this page.
- Link previews in messages and social apps (the page's Open Graph image and title) should use the profile share image (01) and "{Name} on Stack".

## 5 · Bucket link page, signed out (08)

What `stack.app/{handle}/buckets/{slug}` shows to someone not signed in.

- Same top bar (logo, Sign in) and the same floating "Make your own bucket list on Stack · Join free" bar.
- Owner row: small photo, name, "· Bucket list", and a pink **Follow** (asks to sign in).
- Emoji tile, bucket name, item count, the progress bar with "3 of 7 done".
- **To do · N** with empty checks (not tappable for visitors).
- **Done · N** shown to visitors **without strikethrough**: filled check in the bucket's colour, heading in full colour, and the date done on the right. (The owner's own view keeps the strikethrough.)
- Tapping an item opens the item sheet from the bucket tools pack with only the "From {Stack} · Open" card, if that pack is built; otherwise it does nothing.
- Only Public and Invite Only buckets open; Private shows the existing not-found page.
- Open Graph image: the bucket share image (05); title "{Bucket name} · {Name}'s bucket list".

## 6 · Must not change

- Stack sharing works exactly as today.
- The profile and bucket pages for signed-in users stay as they are, apart from the new share entry points.
- Privacy: nothing private appears in any image, preview or page. A profile image only lists public Stacks; a bucket image can be made from a private bucket by its owner (it's their own content), but its link never opens for others.

## Tests

Following the Dec 1 testing defaults (this touches navigation and sign-in, so run the full set once at the end). Add e2e checks for:

- Share profile opens on Image; Save image downloads a 1080 × 1920 PNG; Link tab shows the signed-out page preview; Copy copies `stack.app/{handle}`;
- the profile image shows the Stack count even when counts are hidden; the signed-out page hides it;
- the profile image lists the first four public Stacks in profile order and "+ N more";
- Share bucket from the ⋯ menu; Image shows To do then Done pills with dates; long bucket splits into pages;
- a private bucket's Link tab shows the private message and no Copy; its image still saves;
- signed out: `/{handle}` and `/{handle}/buckets/{slug}` show the pages in 04 and 08, with Sign in and Join free; Follow asks to sign in and returns to the page; a private bucket link shows not found;
- a visitor sees done items with no strikethrough and with dates; the owner still sees strikethrough.
