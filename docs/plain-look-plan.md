# Plain look: build plan

Dec 14, 2026. Written against `main` at `984bcb8` (PR #163). If `main` has moved, re-run the counts in "Where the app is today" before starting.

This plan changes how Stack looks, from Party Mode (cream page, ink borders, hard shadows) to the plain look (white or near-black page, colour only in small pieces). It is a restyle. It does not change what any button does, what is saved, who can see what, or any route.

The pictures are in `project/plain-look/white/` and `project/plain-look/black/`, 23 screens each, same numbers in both folders.

## The look, in six rules

1. **The page is plain.** White `#ffffff` in light, near-black `#0f0d13` in dark. No cream, no tint, no pattern, no background gradient.
2. **Colour lives only in small pieces:** the 5px strip on top of a card or Stack in that Stack's colour, the emoji tile, avatars, date stamps, links, progress bars, and buttons.
3. **No gradient on text.** Pink text is solid pink.
4. **The pink-to-orange gradient appears in three places only:** the ＋ button in the bottom bar, the Publish button, and the strip on a shared profile card.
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
| 9 | 06, 07 shared images | Restyle | `ShareImages.ts`, `ShareCard`, `Share.tsx` | No pattern. See decision 4 for which colour is exported. |
| 10 | 02 explore | Restyle + layout | `explore/ExploreScreen`, `Explore.module.css` | Follow the picture's order of sections. Keep every existing section's data and links. |
| 11 | 03 profile | Restyle + layout | `profile/ProfileScreen`, `ProfileHead`, `ProfileTabs`, `MyStacks` | "Share" button becomes "Connect". "Only you see this" row with four tiles: Buckets, Saved, Drafts, Private. Stacks in a two-column grid. |
| 12 | 15, 16, 17 profile private tabs | Layout | `ProfileTabs`, `BucketsTab`, `MyStacks`, drafts | Tapping a private tile adds it as a third, selected pill beside Stacks and Reposts. Buckets use the grid tile. Drafts: dashed outline, solid DRAFT badge, "Edited …", "Continue editing →". Private: same tile as public with a "🔒 Private" badge. |
| 13 | 14 Buckets tab on home, 13 open bucket | Restyle + layout | `HomeBuckets`, `BucketTiles`, `BucketScreen`, `Buckets.module.css` | Buckets as a third tab beside For you and Following, two-column grid. See decision 2. Open bucket: To do and Done sections, source Stack tag on items. |
| 14 | 08, 09 editor | Restyle | `create/CreateScreen`, `Create.module.css`, `DatePanel` | Two states exactly as today: toolbar while a pick is open; Exit, Saved, Save draft and Finalize when nothing is open. No behaviour change. |
| 15 | 10 finalize | Restyle | same | Preview card uses the feed card. Settings row and Publish (gradient). |
| 16 | 11 inbox | Restyle | `notifications/NotificationsScreen`, `Notifications.module.css` | Needs the inbox handoff built first (date sections, no filters, no Messages); at `984bcb8` it was not. Then: Stack tag gets a small square in the Stack's colour. |
| 17 | 12 edit profile | Restyle | `EditProfileSheet`, `EditLinksSheet`, `PhotoPicker` | Fields as underlined rows; pink underline on the active one. |
| 18 | 18 comments, 19 repost sheet, 20, 21 remix | Restyle | `Sheet`, `CommentBody`, `CommentDelete`, `Repost`, `RemixMark` | Behaviour from #163 unchanged. |
| 18b | 22 another user's profile | Restyle | `u/[handle]/UserScreen`, `VisitorMenu` | Same as the owner profile without the "Only you see this" row. Back arrow in place of the logo. Pink Follow (soft grey "Following" once followed) and Connect. The "Followed by …" line is optional: build it only if the data already exists; otherwise leave it out. |

### Phase 5 · Everything without a picture

**19. Sweep the rest with the same pieces and colours, no redesign:** sign-in sheet, settings, follow lists, block sheet, visibility sheet, date panel, photo picker, the share sheet, profile share, the public link page, Saved, empty states, errors, toasts. If a screen needs a design choice the pictures do not answer, stop and list it.

### Phase 6 · Flip

**20. Make plain the default.** Add Settings → Appearance: System, Light, Dark (System is the default). Run the full test set once. Owner checks on a phone in both colours.

**21. One week later, remove Party.** Delete the `party` values, the `--pm-*` names, the hidden toggle and `?look=plain`.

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
