# Profile: profession and location

Written against `main` at `984bcb8`; `main` has changed since. **Re-check on current `main` first.** Relevant code: `lib/types.ts` (`Profile`), `app/profile/EditProfileSheet.tsx` (+ `EditProfile.module.css`), the profile header (`app/profile/ProfileHead.tsx` / `ProfileHero`, `app/u/[handle]/UserScreen.tsx`), and the signed-out profile page.

Two new optional profile fields, **Profession** and **Location**, shown under the bio with icons. The point is to make people searchable by what they do and where they are later, so **location must be a real place picked from a list**, not free text.

Don't change anything about how Stacks look.

## Pictures

| File | What it shows |
|---|---|
| `01-profile` | A profile with profession and location under the bio. |
| `02-edit-profile` | Edit profile with the two new fields under Bio. |
| `03-location-picker` | Typing a city and picking it from the list. |

## 1 · Data

New columns on `profiles` (migration), all nullable:

| Column | Type | Notes |
|---|---|---|
| `profession` | text | Trimmed, 1–40 characters, or null. |
| `location_name` | text | What shows, e.g. "Mexico City, Mexico". |
| `location_city` | text | e.g. "Mexico City". |
| `location_region` | text | State or region, when the place has one. |
| `location_country` | text | ISO country code, e.g. "MX". |
| `location_place_id` | text | The id from the place-search service, so the same city always matches. |
| `location_lat`, `location_lng` | numeric | For "near me" search later. |

- Add an index on `location_country, location_city` and a lowercase index on `profession`, ready for search.
- Update `Profile` in `lib/types.ts` and every query that reads profiles.
- Row-level security as for the other profile fields: anyone can read, only the owner can write.

**Place search:** use a city search that returns a stable id, city, region, country code and coordinates. Tell me which service you'll use and what it costs before building. Cities only, not addresses or businesses.

## 2 · On the profile (01)

- One line **directly under the bio**, centred, before the counts.
- 💼 **Profession**, then 📍 **Location**, 16 apart. Emoji 14px, text 13 / 600, colour `#3b3548` (dark: the app's secondary text colour).
- If the bio is empty, the line sits where the bio would be.
- Only one filled in → only that one shows. Neither → no line.
- If both don't fit on one line, they wrap onto two lines, each staying whole. Never cut off.
- **Location moves off the @handle line.** The handle line is just `@handle`.
- Same on your own profile, other people's profiles and the signed-out profile page.
- Not tappable yet. (Later, tapping will search; leave a note in the code.)

## 3 · Edit profile (02, 03)

Two new fields **under Bio**, in this order: Profession, then Location. Same field style as Name and Bio.

**Profession**
- Label "Profession", counter `n / 40` on the right.
- 💼 inside the field on the left. Placeholder "What you do, e.g. Chef".
- Free text, trimmed. Empty → null.

**Location**
- Label "Location". 📍 inside the field on the left. Placeholder "Your city".
- Typing (2+ letters) shows a list under the field, up to 5 cities: 📍, the city in bold-ish text, then region and country in grey ("Mexico City · Mexico", "Mexicali · Baja California, Mexico").
- **Only a picked city can be saved.** If someone types without picking and leaves the field, it goes back to what it was. Under the field while it's empty or being edited: "Pick your city from the list so people nearby can find you."
- An ✕ in the field clears the location (saves null).
- Save stores all the `location_*` columns from the picked city.

No "New" labels (the app isn't released).

## 4 · Checks

- Profile with both, only profession, only location, neither, no bio, and a long profession with a long city on a 375px phone.
- Edit profile: type a city, pick it, save, reload; type without picking and leave the field (goes back); clear with ✕.
- The @handle line no longer shows the location anywhere.
- Dark mode.
