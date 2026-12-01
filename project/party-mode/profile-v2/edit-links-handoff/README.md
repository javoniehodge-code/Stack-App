# Edit links: handoff (Party Mode, Dec 1 2026)

Paste or attach this to the Claude Code session working in `javoniehodge-code/stack-app`. It describes the redesigned **Edit links** sheet (Profile › Connect › Edit links). The prototype is `design/Profile v2 - Party Mode.dc.html` (canvas page "Profile v2 - Party Mode"). The screenshots in `screenshots/` are a 402×874 phone at 2×.

Base checked: `origin/main` at **6e8ed26**. The code today is `web/src/app/profile/EditProfileSheet.tsx` (mode `"links"`), `web/src/lib/socials.ts`, and `Profile.socials` / `featured_link_label` / `featured_link_url` in `web/src/lib/types.ts`.

## What changes

| | Today (6e8ed26) | New |
| --- | --- | --- |
| Layout | "Social links" list, then a separate "Custom link" section with type chips and a URL field | **One "Links" card** that looks exactly like the Connect tab, then an **Add a link** box under it |
| Socials | X, Instagram, TikTok, Facebook, YouTube; then Email under "Other links" | Same five, in the order **Instagram, TikTok, X, YouTube, Facebook**, then **Email** directly below Facebook, in the same card, no separate heading |
| Custom links | One: a type chip (Newsletter, Bookings, Website, Shop, Portfolio, Podcast) + URL, stored in `featured_link_*` | **Up to six: one of each type.** Each has an editable heading (starts as the type name) and an address |
| Removing | Clear the field | Clear the field. A custom link with an empty address is dropped on Save. No ✕ button |
| Featured websites | (spec only) up to two titled sites | **Dropped** |

## The sheet, top to bottom (screenshots 1–5)

**Header:** Cancel · **Edit links** · Save (pink). Full-height sheet over the profile.

**LINKS card**: same look as the Connect tab card (white, 2px ink border, 20px radius, 4px ink shadow). One row per link:

- Icon tile (36px, 12px radius, 2px ink border, the platform's or type's colour), **name** (14.5/800), and under it the editable value (13px, muted). A faint ↗ on the right, the same as on Connect.
- Social rows: an "@" prefix and a `username` placeholder. Typing a username or pasting a profile link both work. A pasted link becomes the handle when the field loses focus (`x.com/you_stacks` becomes `you_stacks`; reuse `socialUrl` / the handle parsing in `socials.ts`).
- Email row: `you@example.com` placeholder, `type="email"`.
- Custom link rows (after Email, in the order added): the **name is an input**, so tapping it renames the heading (max 40 characters; empty falls back to the type name). The value is the address; the placeholder is "Delete to remove".
- An empty row is shown slightly greyed (row background `oklch(98.5% 0.01 95)`, ↗ faded). Empty rows never show on Connect.
- Hint under the card: "This is how your Connect tab will look. Empty ones don't show. To remove a link, delete its address. Tap a link's heading to rename it."

**ADD A LINK box** (only while some type is still unused):

- One row: a **type dropdown** on the left (a native `<select>` styled as a 44px pill in the type's colour, showing its emoji and name with a ▾), and a **"Paste the link"** field on the right.
- The dropdown lists **only the types not used yet**. It defaults to Website when that's free, otherwise the first free type.
- **Auto-pick:** while you type the address, the type is guessed until you change the dropdown yourself. Substack, Beehiiv, Buttondown, ConvertKit or Mailchimp picks Newsletter. Calendly, cal.com, Acuity, OpenTable or Resy picks Bookings. Shopify, Etsy, Gumroad, "shop" or "store" picks Shop. Spotify shows, Apple Podcasts or Anchor picks Podcast. Behance, Dribbble or Cargo picks Portfolio.
- **＋ Add** button, full width under the row: yellow when the address looks like a web address, faded otherwise. Enter in the field also adds.
- On Add: a new row is appended to the LINKS card (heading = the type name), the field clears, and the dropdown moves to the next free type. A bad address shows "Paste a web address, like yoursite.com" and a red border.
- Hint: "One of each: Newsletter, Bookings, Website, Shop, Podcast, Portfolio. N types left."
- Once all six types are used, the box is replaced by "You've added one of each link type."

**Save:** checks the email ("Enter an email like you@example.com") and every non-empty custom address ("Enter a web address, like yoursite.com"). Errors show under the row, with the toast "Check the highlighted links", and nothing saves. Otherwise: socials normalised to handles, custom links with empty addresses dropped, `https://` and trailing `/` stripped from stored addresses, the sheet closes and the toast says "Links updated". **Cancel** discards everything.

## Connect tab (screenshot 6)

The order is: socials (Instagram, TikTok, X, YouTube, Facebook), then Email, then custom links in the order added. Each row shows its icon, its heading (the custom heading for custom links), and the handle or address; the row opens the link (`mailto:` for email). With no links, the owner sees "No links yet" + Edit links, and visitors don't see the Connect tab (already agreed).

## Icons and colours used in the prototype

| Link | Icon | Tile colour |
| --- | --- | --- |
| Instagram | IG | `oklch(85% 0.1 340)` |
| TikTok | ♪ | `oklch(85% 0.1 160)` |
| X | 𝕏 | `oklch(90% 0.02 95)` |
| YouTube | ▶ | `oklch(84% 0.12 25)` |
| Facebook | f | `oklch(85% 0.08 255)` |
| Email | ✉️ | `oklch(88% 0.08 250)` |
| Newsletter | 📰 | `oklch(88% 0.08 250)` |
| Bookings | 📅 | `oklch(88% 0.1 150)` |
| Website | 🌐 | `oklch(86% 0.13 85)` |
| Shop | 🛍️ | `oklch(86% 0.1 340)` |
| Podcast | 🎙️ | `oklch(86% 0.1 300)` |
| Portfolio | 🎨 | `oklch(86% 0.12 45)` |

The repo already has `SocialIcon` for the platforms; keep those glyphs and use these tile colours.

## Data (suggested)

Six custom links don't fit in `featured_link_label` / `featured_link_url`. Suggested: a `links jsonb` column on `profiles` holding `[{ type, heading, url }]`, with at most one item per type, in display order. Migrate an existing `featured_link_*` into it as the first item (type = label if it's one of `CONTACT_TYPES`, otherwise Website; heading = label). Keep the old columns until the migration has run everywhere. Validate on the server: allowed types, one per type, heading 40 characters or fewer, and the same URL rules as `toUrl`.

## Acceptance checks

1. Open Edit links: one LINKS card in the order Instagram, TikTok, X, YouTube, Facebook, Email, then custom links. Filled rows look like Connect rows.
2. Paste `https://x.com/you_stacks` into X and leave the field: it shows `@you_stacks`.
3. Type `you.substack.com` in the add box: the dropdown switches to Newsletter. Tap ＋ Add: a Newsletter row appears in the card, the field clears, and Newsletter is gone from the dropdown.
4. Pick Shop, paste `etsy.com/shop/you`, press Enter: a Shop row appears.
5. Rename Newsletter to "The Sunday Stack" and clear Website's address. Save: Connect shows The Sunday Stack and Shop, and no Website row.
6. Enter `not-an-email` as the email and Save: an inline error and the toast appear, and nothing is saved.
7. Add all six types: the add box is replaced by "You've added one of each link type."
8. Cancel after edits: Connect is unchanged.
