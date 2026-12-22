# Profile details pack: status (Dec 22)

Built in one PR. Javonie's call (Dec 22): no city search for now; people type their location by hand. So:

- One text column, `profiles.location_name` (1-60 characters, trimmed), not the pack's `location_*` set. The
  structured columns (city, region, country code, place id, coordinates) come with the city search, in their own
  migration; `location_name` stays what's shown.
- No city list under the field and no "Pick your city from the list…" line. The ✕ still clears it.
- `profession` as in the pack (1-40, trimmed). Lowercase indexes on both, ready for search.

Other choices:

- The fields use the app's current Edit profile style (underlined rows, uppercase labels), as the spec says ("same field
  style as Name and Bio"); the pack's pictures show older boxed fields.
- The @handle line was already just `@handle` (the app never showed a location).
- The profile share image (PR 241) still shows only @handle; the pack doesn't mention it.
- Before the migration is applied the app hides both fields and the line (it reads the columns only when they exist).
