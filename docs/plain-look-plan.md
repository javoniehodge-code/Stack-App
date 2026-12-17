# Plain look: build plan

Dec 14, 2026. Written against `main` at `984bcb8` (PR #163). If `main` has moved, re-run the counts in "Where the app is today" before starting.

This plan changes how Stack looks, from Party Mode (cream page, ink borders, hard shadows) to the plain look (white or near-black page, colour only in small pieces). It is a restyle. Apart from PR 18c (saving to a bucket), it does not change what any button does, what is saved, who can see what, or any route.

The pictures are in `project/plain-look/white/` and `project/plain-look/black/`, 37 screens each, same numbers in both folders.

## The look, in six rules

1. **The page is plain.** White `#ffffff` in light, near-black `#0f0d13` in dark. No cream, no tint, no pattern, no background gradient.
2. **Colour lives only in small pieces:** the 5px strip on top of a card or Stack in that Stack's colour, the emoji tile, avatars, date stamps, links, progress bars, and buttons.
3. **No gradient on text.** Pink text is solid pink.
4. **The pink-to-orange gradient appears on these only:** the ＋ button in the bottom bar, Publish, Save all, the month strip of a date stamp, the dashed date rail, and the strip on a shared profile card. Everything else pink is solid pink, including the profile photo ring. **Decided Dec 15: date stamps and the date rail stay solid pink** (the gradient is for the ＋ button, Publish, Save all and the shared profile card's strip).
5. **Shared images have no pattern background.**
6. **Hairlines, not ink.** Cards and tiles have a 1px border and no drop shadow in light. The 2px ink borders and hard offset shadows of Party Mode go away.

## Colour values

| Role | Light | Dark |
|---|---|---|
| Page | `#ffffff` | `#0f0d13` |
| Card, tile, sheet | `#ffffff` | `#1a1721` |
| Card border | `rgba(27,22,38,.10)` | `rgba(255,255,255,.08)` |
| Divider between rows | `rgba(27,22,38,.08)` | `rgba(255,255,255,.08)` |
| Soft fill (pills, chips, round buttons, inputs) | `rgba(27,22,38,.05)` | `rgba(255,255,255,.08)` |
| Text | `#1b1626` | `#f4f1fa` |
| Secondary text | `#4a4358` | `#cfc9dc` |
| Muted text | `#6e6680` | `#a9a3b8` |
| Idle icon | `#9a92ab` | `#8f889f` |
| Solid button, selected pill | fill `#1b1626`, text `#ffffff` | fill `#f4f1fa`, text `#17131f` |
| Pink as text or icon | `#e0257f` | `#ff7ab5` |
| Pink as a fill (Follow back, Save, send) | `#e0257f`, text `#fff` | same |
| Pink tint (selected tool, date chip) | `rgba(224,37,127,.14)` | same |
| Share-box link | `#1a73e8` | `#6aa9ff` |
| Danger (trash) | `#e5484d` | same |
| Bottom bar | `rgba(255,255,255,.82)` + blur, shadow `0 6px 20px rgba(27,22,38,.10)` | `rgba(30,25,42,.82)` + blur, no shadow |
| Dim behind a sheet | `rgba(10,8,14,.50)` | `rgba(0,0,0,.62)` |
| Gradient | `linear-gradient(135deg,#ff5fa8,#ffb86b)`, text on it `#17131f` | same |

Shapes: feed card radius 28; grid tiles and option cards 20–24; emoji tiles 13–18; pills and buttons fully round; sheets 30 on the top corners. Item numbers stay in the mono font.

Stack colours (`THEME_COLORS` and `CATEGORIES` in `web/src/lib/format.ts`) do not change. They are now used only as fills for the strip, emoji tile, avatar and progress bar. Text on top of a Stack-colour fill is always dark ink (`#17131f`), in both looks.

## Sizes

All values are CSS pixels on a 420px-wide phone (the pictures are exported at 2×, so measure a picture and halve it). The pictures start at the top of the app, below the status bar: keep the app's `--safe-top` and `--safe-bottom` on top of every value here. On narrower phones keep the same sizes and let widths flex; do not scale type down.

### Type

One family: Inter (the pictures use it for everything, titles included; see decision 3). Item numbers use the mono font. Negative letter spacing on large text is part of the look; keep it.

| Use | Size | Weight | Line height | Letter spacing |
|---|---|---|---|---|
| Stack page title | 26 | 800 | 1.05 | −0.035em |
| Inbox / page heading ("Inbox") | 30 | 800 | 1.1 | −0.04em |
| Open bucket title | 30 | 800 | 1.08 | −0.04em |
| Feed card title | 24 | 800 | 1.12 | −0.03em |
| Profile name | 24 | 800 | 1.2 | −0.03em |
| Logo wordmark | 24 (feed), 20 (profile) | 800 | 1 | −0.04em |
| Section heading on Stack page | 19 | 800 | 1.2 | −0.02em |
| Sheet title, Explore section heading | 18 | 800 | 1.2 | −0.02em |
| Profile stat number | 18 | 800 | 1.1 | 0 |
| Pick name | 14.5 (feed), 15 (Stack page) | 650 | 1.3 | 0 |
| Grid tile title | 14–15 | 700 | 1.2 | −0.02em |
| Body: description, bio | 13.5–14 | 400 | 1.45 | 0 |
| Creator name on card | 13.5 | 700 | 1.2 | 0 |
| Buttons (Follow, Connect, Edit profile) | 13.5 | 700 | 1 | 0 |
| Pills: feed tabs, jump chips | 13 / 12.5 | 700 | 1 | 0 |
| Pick note, secondary line | 12.5 | 400–500 | 1.35 | 0 |
| Link in a pick | 12.5 | 700 | 1.3 | 0, underline offset 3 |
| Date / time line on a pick | 12 | 800 | 1.3 | 0 |
| Counts in the card's bottom row | 12.5 | 600 | 1 | 0 |
| Tag pill | 11 | 700 | 1 | 0 |
| Item number (mono) | 11 | 800 | 1.3 | 0 |
| Kicker ("FOOD & DRINK · 7 PICKS"), section labels ("TODAY", "ONLY YOU SEE THIS") | 10.5–11 | 800 | 1.2 | +0.08em, uppercase |
| Badge ("📌 Pinned", "DRAFT") | 10 | 800 | 1 | +0.06em for DRAFT |
| Date stamp: month / day | 8.5 / 16 | 800 | 1 | +0.08em on month |

### Spacing

- Page side margin: **20–22px** for text and lists; **16px** for cards, grouped boxes and sheets' option cards (they sit slightly wider than the text).
- Feed top bar: 26px above, 14px below. Space between feed cards: 16px.
- Inside a feed card: 18px left and right; creator row starts 14px from the top (below the 5px strip); 14px between creator row and title; 4px between title and description; picks list starts 8px below; card bottom row has 10px above and 14px below.
- A pick row: 11px top and bottom on the feed, 14px on the Stack page; 12px gap between number and text.
- Stack page: 20px side padding in the header; 22px under the top buttons; 14px under the emoji tile; 16px above each section heading, 8px below it.
- Grid: 2 columns, 10–12px gap, 20px side margin.
- Sheet: 10px above the handle, 12px below it; rows 11–13px top and bottom; 26px bottom padding before the safe area.
- Bottom bar sits 22px above the bottom edge; the Stack page action bar 20px. Leave `--tabbar-space` under every scroll area so the last item clears it.

### Components

| Piece | Size | Corners | Notes |
|---|---|---|---|
| Feed card | full width − 32 | 28 | 1px border, colour strip 5px on top |
| Grouped box (picks on Stack page) | full width − 32 | 22 | rows inside have 14px side margin and a divider between, none after the last |
| Grid tile (profile, buckets, drafts) | half width | 20–22 | 5px strip; 12–14px padding; emoji tile 40–44 |
| Emoji tile | 56 on Stack page and open bucket, 40–46 in tiles and rows, 42 in the bucket sheet | 13–18 (about a third of its size) | emoji at half the tile size |
| Avatar | 32 on cards, 38 in inbox, 34 in comments, 26 for replies and in stacked pairs, 84 on profile | round | initials 10.5 at 32 |
| Profile photo ring | 84 | round | 3px solid pink ring around the photo |
| Round icon button (back, share, ⋯) | 38 | round | icon 18 |
| Follow ＋ / ✓ and remix button | 32 (feed and Stack page) | round | ＋ glyph 18; remix icon 16 |
| Bookmark button on a pick | 34 | round | icon 15–18; filled bookmark (saved) 22 with no circle |
| Bottom bar | 60 tall | round | icons 22, 22px apart; ＋ 44 round |
| Stack page action bar | 62 tall | round | Save all button 46 tall, 18px side padding |
| Primary buttons (Follow, Connect, Edit profile) | 42 tall | round | two side by side, 8px gap |
| Large buttons (Finalize, Publish, Done, Add item) | 50–54 tall | round | |
| Segmented switch (For you / Following, Stacks / Reposts) | 4px inner padding; each pill 8px × 14–16px | round | selected pill = solid fill |
| Jump chips | 32 tall, 13px side padding | round | 8px apart |
| Tag pill | 4px × 9px padding | round | 7px above, 4px right |
| Stat box (Stacks / Followers / Following) | 11px vertical padding | 20 | dividers between |
| Private row ("Only you see this") | 10px padding, dashed border | 20 | four tiles, 6px gap, tile corners 14 |
| Bottom sheet | full width | 30 on top only | handle 40 × 4.5, 40% muted |
| Option card in a sheet (Repost / Remix) | full width − 32, 14px padding | 20 | icon tile 46, corners 15 |
| Toast / pill above the bar | 44–46 tall | round | sits 94–96px above the bottom edge; emoji circle 32 |
| Progress bar | 4–5 tall (7 on open bucket) | round | |
| Date stamp | 40 wide | 11 | month strip on top, day below |
| Date rail | 2 wide, dashed 4/4 | — | centred in a 40px column |
| Card bottom row counts | 7px × 10px padding each, 8px apart | round | icon 15; zero hides the number |
| Switch (toggle) | 46 × 28, knob 22 | round | on = pink |
| Editor toolbar | each tool 50 tall | 13 | label 9px / 700 under a 16px icon |

### Icons

Line icons, 24px grid, **2px stroke**, round caps and joins, no fill unless the state is "on". Sizes: 22 in the bottom bar, 18 in round buttons, 15–16 inline with text. The four bar icons and the remix icon are the ones from the remix handoff (#162, #163); reuse them, do not redraw.

### How to check

For each screen, put the build and the picture side by side at the same width (420px, or halve the picture) and compare: title size, side margins, card corners, row heights. If something is within 1–2px, leave it; if a whole block is off, fix the spacing value, not the picture.

## Where the app is today

- Colours are named in `web/src/app/globals.css`, but the screens mostly do not use the names. The 36 CSS module files hold about **1,080 colours written out by hand** (211 different values). The Party ink `oklch(22% 0.04 300)` alone is typed 292 times.
- About 129 `2px solid` borders and 63 hard offset shadows are also written out by hand.
- The biggest files: `create/Create.module.css` (235 colours), `components/Buckets.module.css` (111), `components/Cards.module.css` (106), `explore/Explore.module.css` (52), `components/ThemedStack.module.css` (51).
- There is no dark mode. `color-scheme: light` and `themeColor: "#fcf9ea"` are fixed.
- An open Stack paints the whole page in the Stack's colour (`usePageColor`).
- Shared images are drawn with their own colours (`ShareImages.ts`, `ShareCard`, `ProfileShare.tsx`).

So the first real job is not the new look. It is getting every screen to take its colours from one place. Until that is done, a new look cannot be switched on and off.

## Before starting

Land the earlier handoffs that change structure first, in Party look, so this plan only restyles them: the inbox (date sections, no filters), the share screen update, and anything else still open. At `984bcb8` the inbox handoff was not in the code. Restyling a screen that is about to be rebuilt is wasted work.

## How it is built: one switch, old look stays the default

`<html>` carries two attributes: `data-look` (`party` or `plain`) and `data-scheme` (`light` or `dark`). `party` stays the default until the last phase. The owner can turn `plain` on for his own browser (a hidden toggle in Settings, also `?look=plain` on a preview link, remembered in local storage). Users see no change until the flip.

This is why the work can merge to `main` in small pieces while other features keep landing. No long-lived branch.

## Phases

Each numbered item is one pull request unless it says otherwise.

### Phase 0 · Baseline

**0. Photograph the app as it is.** Add one script that opens every screen and sheet at phone width with seeded data and saves a screenshot. List the screens in `docs/plain-look-checklist.md`, one line each. These pictures are the proof, in Phase 2, that nothing moved.

### Phase 1 · The switch

**1. Named colours for both looks.** In `globals.css`, define one set of role names (page, card, border, divider, soft fill, text, secondary, muted, idle icon, solid, on-solid, pink text, pink fill, pink tint, link, danger, bar, dim, plus border width, card shadow, card radius). Give them three sets of values: `party` (today's exact values), `plain` light and `plain` dark (table above). Keep the old names (`--pm-ink` and so on) pointing at the new ones so nothing breaks. Add the attribute, the hidden toggle and `?look=plain`. Set `color-scheme` and the browser `theme-color` from the look. No screen changes in this PR.

### Phase 2 · Move every screen onto the names (no visible change)

**2–5. Replace hand-written colours with the names, file by file.** Party look must be pixel-identical before and after, checked against the Phase 0 pictures. Split by size:

- 2: `Create.module.css`, `DatePanel.module.css`
- 3: `Cards.module.css`, `ThemedStack.module.css`, `Detail.module.css`, `StackReader.module.css`, `PickDates`, `RemixMark`, `Repost`
- 4: `Buckets.module.css`, `StackBuckets`, `HomeBuckets`, `Explore`, `Feed`, `AppShell`
- 5: everything else (profile, notifications, settings, sheets, auth, share), plus colours typed inside `.tsx` files

Rules for these four: a colour that matches a role becomes that role. A colour with no matching role is listed in the PR, not guessed. Borders and shadows move to the border-width and shadow names, so the plain look can thin them in one place. Stack colours and social-brand colours are left alone.

After Phase 2, turning on `plain` should already give a roughly right app in white and black. That is the first thing to look at on a phone.

### Phase 3 · Shared pieces

**6. Build the pieces every picture uses, under `plain` only:** card with strip, grid tile, emoji tile, pill and tag, round button, solid and soft buttons, segmented switch, bottom sheet with handle and dim, bottom bar, row divider, progress bar. Reuse the existing components (`Sheet`, `TabBar`, `StackCards`, `BucketTiles`); do not add a second set.

### Phase 4 · Screens, in pack order

One PR per line. Each PR gets only its own pictures. "Restyle" means colours, borders, spacing and type only. "Layout" means something moves or is added, and the note says what.

| PR | Pictures | Kind | Main files | Notes |
|---|---|---|---|---|
| 7 | 01 feed | Restyle | `FeedScreen`, `Feed.module.css`, `StackCards`, `Cards.module.css` | Card: strip, creator row with picks count and round follow, title, description, picks, compact bottom row. All already built in #153; this is styling. |
| 8 | 04, 05, 23 Stack page | Restyle + layout | `s/[id]/DetailScreen`, `StackView`, `ThemedStack`, `StackReader`, `usePageColor` | Page stays white or black; the Stack's colour is a strip at the very top, not the whole page. Sections scroll down with jump chips: day chips when picks have dates (04, 05), section-name chips when they don't (23). A Stack without dates keeps its item numbers and has no stamps or rails. Bookmarks, links, tags and dates stay on every pick. |
| 9 | 06, 07, 37 shared images | Restyle + layout | `ShareImages.ts`, `ShareCard`, `Share.tsx` | **The Stack share image follows the expanded Stack page, not a card on a blank page.** Page 1: thin strip in the Stack's colour across the top; emoji tile with a soft glow in the Stack's colour; category line (`CATEGORY · N PICKS`); title (28px, 800); description; creator row (avatar, name · time). Then the picks in the same rounded box as the Stack page: number, name, note, links (blue), tags, date lines if the pick has a date, section headings above each section. **No save buttons.** Page 2 onward: no creator; a small "continued" line with the emoji tile and title, then the next picks. **Pagination fills each page:** add picks until the next would overflow; then stretch the space between picks (up to 26px above and below each, 34 on the last page) so the box reaches the bottom. Type stays the same size on every page of a multi-page Stack. A Stack that fits on one page (37) grows its content up to 25% to fill it. **Footer:** page number bottom right on every page ("1 / 2"); "Make your own Stack at stack.app" centred, **on the last page only**. No pattern, no curated or stats card. White or black follows the person's look. | **Built Dec 16. Replaced Dec 17 by the share image pack (`docs/packs/share-image/`).**
| 9b | 29–32 profile sharing; 33–36 bucket sharing | Restyle | `ProfileShare.tsx`, `ProfileShare.module.css`, `Share.tsx`, `ShareSheet.module.css`, `ShareImages.ts`, `u/[handle]/UserScreen`, `[handle]/buckets/[slug]/BucketScreen` | **The behaviour is a separate pack, `claude-code-sharing-pack`; build that first. Here, restyle what it built.** Summary: profile and bucket sharing work like Stack sharing: a share screen with 📸 Image and 🔗 Link tabs. *Image tab* (30, 34): the share image, then Save image and Share…. *Link tab* (31, 35): a live preview of the link page exactly as a signed-out visitor sees it (same approach as the Stack's `?preview=link` frame), the address in blue underlined with Copy, then Share link…. **Profile image** (29): photo, name, `@handle · N Stacks`, "My Stacks" with the first four public Stacks in profile order (pinned first) as rows with colour, emoji, title and `N picks · category`, "+ N more", and "See them all at stack.app/{handle}". The Stack count always shows on the image, even if the creator hides counts on their profile. **Bucket image** (33): header with emoji, "{First name}'s bucket list", title and a small done ring (3/7); "Still to do" list with notes; then "Done" as solid pills in the bucket's colour with a dark check and the date each was done (`done_at`), never struck through; "Make your own bucket list at stack.app". Long buckets split into pages like Stacks. **Signed-out link pages** (32, 36): browser address, a top bar with the logo and Sign in, no app bottom bar, and a floating "Make your own … on Stack · Join free" bar. Profile page: photo, name, handle, location, bio, counts (follows the creator's hide-counts setting), Follow (asks to sign in) and Connect, Stacks / Buckets switch (Buckets only if they have public buckets), grid with pinned first. Bucket page: owner row with Follow, emoji, title, progress, To do, and Done shown to visitors **without strikethrough**, with a filled check and the date done. A private bucket can't be shared by link: the Link tab says "Make this bucket Public or Invite Only to share a link" and the Image tab still works. |
| 10 | 02 explore | Restyle + layout | `explore/ExploreScreen`, `Explore.module.css` | Follow the picture's order of sections. Keep every existing section's data and links. |
| 11 | 03 profile | Restyle + layout | `profile/ProfileScreen`, `ProfileHead`, `ProfileTabs`, `MyStacks` | "Share" button becomes "Connect". "Only you see this" row with four tiles: Buckets, Saved, Drafts, Private. Stacks in a two-column grid. |
| 12 | 15, 16, 17 profile private tabs | Layout | `ProfileTabs`, `BucketsTab`, `MyStacks`, drafts | Tapping a private tile adds it as a third, selected pill beside Stacks and Reposts. Buckets use the grid tile. Drafts: dashed outline, solid DRAFT badge, "Edited …", "Continue editing →". Private: same tile as public with a "🔒 Private" badge. |
| 13 | 14 Buckets tab on home, 13 open bucket | Restyle + layout | `HomeBuckets`, `BucketTiles`, `BucketScreen`, `Buckets.module.css` | Buckets as a third tab beside For you and Following, two-column grid. See decision 2. Open bucket: To do and Done sections, source Stack tag on items. The open bucket's new tools (bar, item sheet, select, reorder, swipe, menu) are a separate pack, `claude-code-bucket-tools-pack`; if it has been built, restyle those screens here too. |
| 14 | 08, 09 editor | Restyle | `create/CreateScreen`, `Create.module.css`, `DatePanel` | Two states exactly as today: toolbar while a pick is open; Exit, Saved, Save draft and Finalize when nothing is open. No behaviour change. |
| 15 | 10 finalize | Restyle | same | Preview card uses the feed card. Settings row and Publish (gradient). |
| 16 | 11 inbox | Restyle | `notifications/NotificationsScreen`, `Notifications.module.css` | Needs the inbox handoff built first (date sections, no filters, no Messages); at `984bcb8` it was not. Then: Stack tag gets a small square in the Stack's colour. |
| 17 | 12 edit profile | Restyle | `EditProfileSheet`, `EditLinksSheet`, `PhotoPicker` | Fields as underlined rows; pink underline on the active one. |
| 18 | 18 comments, 19 repost sheet, 20, 21 remix | Restyle | `Sheet`, `CommentBody`, `CommentDelete`, `Repost`, `RemixMark` | Behaviour from #163 unchanged. |
| 18b | 22 another user's profile | Restyle | `u/[handle]/UserScreen`, `VisitorMenu` | Same as the owner profile without the "Only you see this" row. Back arrow in place of the logo. Pink Follow (soft grey "Following" once followed) and Connect. The "Followed by …" line is optional: build it only if the data already exists; otherwise leave it out. |
| 18c | 24–28 save to a bucket | Behaviour + restyle | `StackBuckets`, `BucketEditor`, `Sheet`, the pick bookmark in `StackView` / `ThemedStack` | **This one changes behaviour.** Tapping a pick's bookmark opens the bucket sheet straight away: no menu, no "Select more picks" step. Buckets listed with last used first ("Last used" label), each with a round check, and "＋ New bucket" at the bottom. First save: tapping a bucket adds the pick, closes the sheet, fills the bookmark in that bucket's colour and shows a toast "Added to {bucket}". Tapping a filled bookmark reopens the sheet with every bucket it's in checked; tapping a row adds or removes it from that bucket, and Done closes. A pick can be in several buckets; the database change for that is in the bucket tools pack (section 11, change 1). Build that pack first, or include that change here. "Save all" opens the same sheet titled "Save all N picks" and adds every pick to the bucket tapped. Option (27, 28): a switch at the bottom of the sheet, "Use it for the rest of this Stack", off by default. When on, the bucket tapped becomes this Stack's save target: every later bookmark tap on this Stack saves straight there with no sheet, and a pill above the bottom bar shows "Saving to {bucket} · {count}" with Stop. It ends on Stop or when leaving the Stack; it never carries to another Stack. Tapping a filled bookmark still opens the sheet. Remove the old menu and the select-more mode. Can ship in Party look first. |

### Phase 5 · Everything without a picture

**19. Sweep the rest with the same pieces and colours, no redesign:** sign-in sheet, settings, follow lists, block sheet, visibility sheet, date panel, photo picker, the share sheet, profile share, the public link page, Saved, empty states, errors, toasts. If a screen needs a design choice the pictures do not answer, stop and list it.

### Phase 6 · Flip

**20. Make plain the default.** Add Settings → Appearance: System, Light, Dark (System is the default). Run the full test set once. Owner checks on a phone in both colours.

**21. One week later, remove Party.** Delete the `party` values, the `--pm-*` names, the hidden toggle and `?look=plain`. **Done Dec 16** (Javonie: right after the Stack share image, not a week later): the party values and the `--p-*`/`--pm-*` names are gone, `?look=party` does nothing, and the party-only pieces of the screens and the party share images are removed. `<html>` keeps `data-look="plain"` because the styles are scoped to it.

## Rules for every PR

- **Looks only.** If a picture shows different words, counts, sample data or an extra control compared with the live app, the live app wins. The only layout changes allowed are the ones named in the table.
- **Party look must not change** until PR 20. Every PR shows the affected screens in three states: party, plain white, plain black.
- **Use the names.** No new hand-written colour in any file. A PR that adds one should fail review.
- **Check contrast in dark.** Body text at least 4.5:1, muted text at least 3:1 on its background.
- **Testing follows the Dec 1 defaults:** affected suites plus the screenshot check for each PR; the full set once at PR 20. Send the Vercel preview link with `?look=plain` each time.
- **Keep the diff small.** One status line per PR in `docs/plain-look-checklist.md`.
- **Phone width only.** Desktop is postponed.

## Decisions for the owner

Each has a default so work is not blocked. Say if you want the other option.

1. **Link colour inside picks.** The live app uses blue links (your Dec 13 rule). The pictures show pink links. *Default: keep blue, as live; read pink links in the pictures as blue.* **Decided Dec 14: pink, as in the pictures** ("makes the platform really unique"); the share box's address stays blue.
2. **Buckets on the home page.** Picture 01 shows a bucket strip above the feed; picture 14 shows Buckets as its own tab. *Default: tab only, strip removed, so buckets live in one place.*
3. **Title font.** The live app uses Outfit for titles; the pictures use Inter at heavy weight. *Default: follow the pictures.*
4. **Colour of a shared image.** *Default: it matches the look the person is in, white or black.* The other option is always white.
5. **Dark at launch.** *Default: ship white and black together at the flip.* Both are built from PR 1, so holding black back saves little. **Confirmed Dec 14: together.**
6. **Share profile.** No new design was approved. *Default: restyle the existing one in PR 19.*

## Order of what you will see

- After PR 1: nothing.
- After PR 5: turn on plain and the whole app is roughly white or black, with rough edges.
- After PR 8: feed and Stack page look like the pictures. This is the point to judge the look on a real phone before the rest is built.
- After PR 18: every pictured screen is done.
- After PR 20: users see it.
