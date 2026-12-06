# Sharing: share images, share sheet, link page (Dec 6 2026)

**Design reference:** Claude Design canvas › **Stack App - Party Mode**. Open any Stack and tap Share; the Link tab's **Open page** shows the link page. A copy of the canvas file is in `design/`. Search it for `Share as images (Dec 6)` and `Link page (Dec 6)`; the logic lives in `_shareVM` and `_measureFeed`.

**Folders:**
- `screenshots/`: a phone at 2×.
- `images/`: real 1080×1920 exports from the design for 4 Stacks. Use them as the visual target.

**Repo checked:** `origin/main` at **afc7500**.

**Main files:**
- `web/src/components/Share.tsx`: `ShareSheet`, save and share helpers.
- `web/src/components/StoryPages.ts`: `layoutStory`, `drawPage`, `pagePng`.
- `web/src/components/Share.module.css`.
- The link page is `/{handle}/{slug}` (`web/src/app/[handle]/[slug]/page.tsx`), which renders `DetailScreen` + `ThemedStack`.

**Colours:**
- ink `oklch(22% 0.04 300)`;
- card `oklch(99.5% 0.01 95)`;
- muted `oklch(41.5% 0.035 300)`;
- hairline `oklch(91.2% 0.025 95)`;
- pink `oklch(55% 0.22 350)`.
- The page background is the Stack's own theme colour (`stackTheme(stack).color`), with its emoji wallpaper.

**Spec:** `docs/stack-spec.md` Flow 4 still describes a Reels video with a cover, frames of 5 picks and an end card. Replace it with this file. Images replace the video. There is no MP4.

---

## 1. Share sheet: two tabs

Screens: `01`, `03`.

- A segmented control at the top: **📸 Images** · **🔗 Link**. It opens on Images, and the × closes the sheet.
- **No "In a text" preview.** A texted link shows however the phone renders it, from the page's Open Graph tags (which already exist).
- Sharing never changes the Stack. For your own Private Stack, keep today's behaviour: offer to make it shareable instead of opening the sheet.

## 2. Images tab

Screens: `01`, `02`. Images: `images/`.

**Preview:**
- The images sit in a row that swipes sideways and snaps to each image. Each preview is 252×448 with a 14px radius and a drop shadow, and has "1 / 3" under it ("1 image" when there's only one).
- Under the row: "**N images · 1080×1920**" and a **Show safe zones / Hide safe zones** toggle.
- The toggle (preview only, never exported) shades a 58px strip on the right and the bottom 130px (in the 405×720 layout units of section 3), labelled "App buttons and caption sit here".

**Bottom sheet:**
- A caption row with **Copy caption**. Caption: `{title} {emoji} {N} picks, full list + links in bio. #stack #{slug} #{up to 2 tags}`. Toast "Caption copied".
- Buttons: **Share…** (outlined) · **Save N images** (dark). It reads "Save image" for one image. There are no separate TikTok or Instagram buttons (decided Dec 6).
- **Share…** hands all the images to the system share sheet (`navigator.share({ files })`, as `saveImageFiles` does today), where TikTok, Instagram and the rest appear. Where file sharing isn't supported, it downloads them like Save.
- Save keeps today's behaviour: share sheet with files on phones, a download each on desktop. Toasts "N images saved" / "Image saved".

## 3. The images: one card, screenshotted as it scrolls

This replaces the current `StoryPages.ts` layout rules (cover vs slim header, lines never split, "cont.", the 5-page cap with "See all", "Make your own stack →").

**Every image is the same card**, as if you took a screenshot of one card, scrolled it, and took another.

**Layout units:** a **405×720** page, exported at ×2.667 to **1080×1920**. Today's 393×699 is fine if you scale every number below by 393/405.

**Page:**
- Fill: the Stack's theme colour.
- Emoji wallpaper: the Stack's emoji repeated, 26px, line-height 44, letter-spacing 20, opacity 0.2.

**Card frame:**
- Left/right 18, **top 32**, **height 612** on every image except the last.
- Card colour, 2px ink border, radius 26, shadow `5px 5px 0` ink. Content is clipped inside.

**Header band:** on every image, identical. It's the feed card's top bar:
- 52px tall, theme colour with a faint emoji wallpaper (22px, opacity 0.18), 2px ink rule under it;
- left: a pill "{emoji} {N} picks" (28px tall, white 88%, 2px ink border, 12px/800);
- right: the time since publishing ("2d"), 12px/700 on a white-70% pill.

**Content:** 18px side padding. Top padding is 18px on image 1 and 14px on later images.

- **Image 1** starts with the author row (30px ink avatar with initials, name 14px/600, @handle 13px muted; **no Follow**), then the title (Outfit 24px/800), the description (13.5px muted), and 16px of space.
- Then every pick, styled as on the feed card:
  - section titles (3px ink bar + Outfit 18px/800 + 1.5px ink rule);
  - number (Plex Mono 12px) or bullet;
  - heading 15px, note 14px;
  - **all** tags as 22px pills with a 1.5px ink border;
  - hairline between picks.
  - **No link arrows.**
- **Later images: no title, no author, no "cont.", no page counter.** The content simply continues from where the last image stopped.

**Where an image ends (the cut):**
- Fill the card. **An image may end in the middle of a pick.** A cut can land:
  - just under any line of text (line box bottom + 4px);
  - under a row of tags (pill bottom + 6px);
  - at the end of a pick.
- **Never end an image right under a section title.** If the next possible cut is the title's own line, cut before the title so it moves to the next image with at least one line under it.
- The next image starts exactly at the cut.
  - If it starts with a section title, skip the title's 18px top padding so there's no gap under the header band.
  - On image 1, the content area is 612 − 130 = **482px** of Stack content. On later images it's **486px**.
- **Measure with the page fonts.** Today's code already waits for `document.fonts.ready`. Use the real line boxes (canvas `measureText` with your wrapping, or a hidden DOM copy at 329px content width plus `Range.getClientRects`, which is what the design does), not estimates.
- No page cap: 15 picks fit in about 5 or 6 images.

**Footer:** 50px, hairline on top.
- **Last image:** the counts bar (💬 comments · ♡ likes · 🔖 saves at 55% opacity · ↻ reposts). Counts are 13px/600 muted, spaced evenly.
- **Every other image:** a **blank** footer, the same 50px with the hairline and nothing in it.

**Last image:**
- The card **ends where the content ends**, so it can be half height. Height = 4 (borders) + 52 (header) + top padding + content left + 6 + 50 (footer).
- The image before it must leave the last image room for the tagline: the last image may only hold at most 486 − 40 = **446px** of content.
- **Tagline** 22px under the card, centred: a pill 42px tall, card colour, 2px ink border, `3px 3px 0` ink shadow, reading "Make your own Stack at **stack.app**". The text is 15px/700; the wordmark is Outfit 17px/900 with a pink dot. **The name and domain are placeholders** until Stack's name and domain are final. Keep them in one constant so they're easy to change.

**One-image Stacks:** the same card, ending with the counts bar, then the tagline.

## 4. Link tab

Screen `03`.

- **Preview:** a browser frame (top bar with 🔒 and the short URL) showing the link page from section 5 at about 77% scale. It scrolls.
- **Bottom sheet** (unchanged):
  - the URL field with **Copy** (toast "Link copied · {url}");
  - **Open page** (new tab);
  - **Add to bio**: copies the link, closes the sheet, toasts "Link copied. Paste it into your bio".
- **Unlisted Stacks** keep the note "🔗 Unlisted: only people with this link can open the page."

## 5. The link page: the Stack, fully expanded

Screens: `04`, `05`, `06`. This is what someone **who isn't signed in** sees when they open the link. **Signed-in people who open a link get the normal Stack page** (`DetailScreen` as today: comments sheet, Remix, action bar). Decided Dec 6.

- **Page:** theme colour with the emoji wallpaper (24px, line-height 40, letter-spacing 18, opacity 0.2), padding 20px 14px 30px.
- **One card**, the same frame as section 3 but as tall as the Stack, with nothing cut:
  - header band ("{emoji} N picks", time);
  - author row (no Follow), title as an `h1`, description;
  - **every** pick with all its tags **and its link arrow**. The arrow is a 30px white circle with a 1.5px ink border, a `2px 2px 0` shadow and a hyperlink-blue ↗, at the top right of the pick. It opens the link in a new tab with `rel="nofollow noopener noreferrer ugc"`, and the pick's text keeps 44px clear of it on the right.
  - No tag filter.
- **Comments at the end of the card**, collapsed:
  - A row with a hairline on top, 48px tall: "💬 **View N comments**" and a chevron.
  - Tapping it shows the comments inline: 26px initial avatar, **@handle** in bold, then the text, 13.5px. The row then reads "Hide comments" and the chevron flips.
  - No comments: "No comments yet".
  - Read only: there's no comment box on this page.
  - Hidden or spam comments stay hidden.
- **Under the card:**
  - A full-width dark button with radius 18 and a `3px 3px 0` pink shadow: "🪣 **Save these picks to your bucket list**", and under it in small text "Free on stack · check them off as you go". It asks the visitor to sign in ("Sign in to save these picks to your bucket list."), then opens the Stack in the app, where they choose picks (see the buckets handoff).
  - Then "**made with stack.**" (Outfit 15px/900, pink dot), centred.
- **Private or deleted Stack:** keep today's "This stack isn't available" page.

## Checks

- S-1: The share sheet shows tabs Images and Link, with no "In a text".
- S-2: Mexico City Bars (7 picks) makes 3 images that match `images/mexico-city-bars-*`.
  - Image 1 ends under Baltra Bar's tags.
  - Image 2 ends on the line "07 Salón Cielito Lindo".
  - Image 3 starts with its note and is a short card.
- S-3: Etsy Finds makes 2 images. "For the desk" and "Brass paperweight…" are at the bottom of image 1, and the pick's note continues at the top of image 2.
- S-4: No image ends with a section title as its last line.
- S-5: Every full image has the 612-tall card at top 32, the header band and a blank footer. Only the last has the counts bar and the tagline.
- S-6: Saved files are 1080×1920 PNGs named `{slug}-{n}.png`. Safe-zone shading never appears in them.
- S-7: The link page shows every pick with its arrow, comments collapsed at the end, then the bucket-list button and "made with stack."
- S-8: Signed out, the bucket-list button asks the visitor to sign in first.
- S-9: Signed in, opening the same link shows the normal Stack page, not the link page.
- S-10: The Images tab has exactly two buttons, Share… and Save N images.

## Decisions (Dec 6)

- One **Share…** button replaces the TikTok and Instagram buttons.
- Signed-in people who open a link see the normal Stack page. Only people who aren't signed in see the link page.
- "stack.app" in the tagline is a placeholder until the name and domain are final.
