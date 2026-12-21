# Link previews: how it works

Written against `main` at `984bcb8` (Next.js 16). Re-check on current `main` first.

**The app is now called Tundra.** This pack sets what shows when someone texts or posts a Tundra link (iMessage, WhatsApp, Slack, X, etc.). Today there is no preview image, so a texted link shows only the page title and the address, and the title still says "Stack".

Build the Tundra logo pack first (it adds the `TundraLogo` and the bookmark icon). This pack **does** change page titles and metadata, which the Tundra pack left alone.

## Pictures and files

| File | What it shows |
|---|---|
| `images/01-in-imessage` | All four previews as they look in an iMessage thread. |
| `images/02-stack` … `05-default` | Each preview image at its real size, 1200 × 630. |
| `reference-html/*.html` | The four images as plain HTML, with every size and colour. Open them in a browser at 1200 × 630. Build from these. |
| `assets/tundra-bookmark.svg` | The logo icon. |

## 1 · The four previews

| Link | Route | Image | Title under the image |
|---|---|---|---|
| **Stack** | `/[handle]/[slug]` (and `/s/[id]`, which forwards) | `02-stack` | `{Stack title}` |
| **Profile** | `/[handle]` (and `/u/[handle]`, which forwards) | `03-profile` | `{Name} (@{handle})` |
| **Bucket** | `/[handle]/buckets/[slug]` | `04-bucket` | `{Bucket title} · {First name}'s bucket list` |
| **Default** | `/` and every other page (Explore, settings, invites, not found, private) | `05-default` | `Tundra` |

The grey line under the title is the domain; the phone fills it in.

## 2 · How to build it

- Use Next's file convention: an `opengraph-image.tsx` in each route folder, drawn with `ImageResponse` from `next/og`, **1200 × 630**, PNG.
  - `app/opengraph-image.tsx`: Default. It covers every page without its own.
  - `app/[handle]/opengraph-image.tsx`: Profile.
  - `app/[handle]/[slug]/opengraph-image.tsx`: Stack.
  - `app/[handle]/buckets/[slug]/opengraph-image.tsx`: Bucket.
  - Also add `twitter-image` (same image) or set `twitter: { card: "summary_large_image" }` so X shows the big image.
- **Fonts:** DM Sans 600, 700, 800 loaded as font data (`ImageResponse` takes `.ttf`, `.otf` or `.woff`, not `.woff2`). Keep the files in the repo.
- **Emoji:** `ImageResponse` can't use Apple's emoji. Use its `emoji` option (`"twemoji"` or `"noto"`); tell me which you pick and show me a sample.
- **Logo:** the gold bookmark SVG as an `<img>` with a data URL, next to "Tundra" (word 34px, icon 42px, gap 8.5px).
- **Metadata** (in each route's `generateMetadata` and `layout.tsx`):
  - `metadataBase`: the site's real address, from an env var (e.g. `NEXT_PUBLIC_SITE_URL`). Images need absolute URLs. **The domain isn't decided yet: ask me before shipping.**
  - `openGraph.siteName: "Tundra"`, `openGraph.title` = the title in the table above (no "· Tundra" on the end), `openGraph.description` (below), `type: "article"` for Stack and Bucket, `"profile"` for Profile, `"website"` for Default.
  - `layout.tsx`: `title: { default: "Tundra", template: "%s · Tundra" }`, `appleWebApp.title: "Tundra"`, description "Short lists of anything worth remembering."
  - Descriptions (some apps show them under the title): Stack = the Stack's description, else its first 3 pick names joined with " · ". Profile = bio, else "Stacks by @{handle}". Bucket = "{N} to do · {M} done". Default = the tagline.
- **Private things never leak.** A private Stack, a private bucket, a blocked or missing profile: use the Default image and title. Invite Only Stacks and buckets can show their own preview (the link already works for anyone who has it), but keep `robots: noindex`.
- **Caching:** regenerate when the page's data changes; at most every hour (`revalidate = 3600`) is fine. Messaging apps cache a preview on their side, so an edit won't change a preview that was already sent.

## 3 · Layout (all four, from the reference HTML)

- Background: the colour (see each), full bleed.
- White card inset **56 top and bottom, 64 sides** → 1072 × 518, radius **40**, padding **44 top, 52 sides**. Content clips inside the card.
- Logo bottom right of the card: 52 from the right, 40 from the bottom.
- Header row: a 76 × 76 tile (radius 22, emoji 42) or 76 round photo, 20 gap, then two lines:
  - Kicker: 22 / 700, letter-spacing 0.08em, upper case, `#6e6680`.
  - Line under it: 24 / 600, `#4a4358`, 4 below.
- Title: 66 / 800, letter-spacing −0.03em, line height 1.05, `#1b1626`, 26 below the header. **Max 2 lines**, then "…". With a 2-line title, show 2 rows instead of 3.
- Rows start 24 below the title. Each row is 1 line; long text ends in "…".

### Stack (02)
- Background: the Stack's colour (`stackTheme(stack).color`). Tile: the Stack's colour and emoji.
- Kicker: `{CATEGORY} · {N} PICKS`. Line: `by {name}`.
- Rows: the first 3 picks: number `01` in monospace 22 / 700 `#6e6680`, 34 wide, 20 gap, name 30 / 700. Row padding 9 top and bottom.

### Profile (03)
- Background: lavender `#c9b8ff` (profiles have no colour of their own).
- Photo 76 round; no photo → initials 28 / 800 on lavender.
- Kicker: `@{HANDLE} · {N} STACKS` (public Stacks; always shown, even if the creator hides counts). Line: the bio, 1 line, "…"; no bio → location; neither → skip the line.
- Title: their name.
- Rows: their first 3 public Stacks in profile order (pinned first): 40 tile (radius 12, emoji 22), 18 gap, title 30 / 700, then `{N} picks` 22 / 600 `#6e6680`. Row padding 7. No public Stacks → one row "No Stacks yet" in `#6e6680`.

### Bucket (04)
- Background: the bucket's colour. Tile: the bucket's colour and emoji.
- Kicker: `BUCKET LIST · {M} OF {N} DONE`. Line: `{First name}'s bucket list`.
- Title: the bucket's name.
- Rows: to-dos first, then done items, 3 in all. To-do: 30 circle, 2.5px ink border, white. Done: 30 circle filled with the bucket's colour, dark check, never struck through. 18 gap, name 30 / 700. Row padding 8.

### Default (05)
- Background: gold `#f6c45d`, to match the bookmark.
- Card content centred vertically, padding 0 × 70.
- Logo large: word 92 / 800, icon 115.
- Tagline 40 / 600 `#4a4358`, 22 below: "Short lists of anything worth remembering."
- A row of six 64 tiles (radius 18, emoji 34, 14 gap), 46 below: 🍸 `#f6c45d`, 🎤 `#ff9ecb`, ✈️ `#8fe0b8`, 🍜 `#ffb199`, 📚 `#a9c7ff`, ⛺ `#dde07c`.

## 4 · Checks

- Open each route's `/opengraph-image` in the browser and compare with `images/02`–`05`.
- Long title (60 characters), long pick names, missing description, missing photo, profile with no Stacks, bucket with all done, private Stack and bucket (must show Default).
- Paste a Stack, profile and bucket link from the Vercel preview into iMessage and Slack; send screenshots.
- Run the metadata through a checker (e.g. opengraph.xyz) and send the result.
