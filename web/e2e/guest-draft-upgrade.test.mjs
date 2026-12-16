// Unit checks for drafts kept in a browser from before the 20 categories and 8 colours (Explore pack; Javonie, Dec 16):
// a guest draft in localStorage never goes through the database migration, so reading it maps old category names
// and colours to the new ones before the editor checks them. No network.
//
//   node --experimental-strip-types web/e2e/guest-draft-upgrade.test.mjs
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`export async function resolve(s, c, next) {
      if (/^\\.\\.?\\//.test(s) && !/\\.[cm]?[jt]sx?$/.test(s)) { try { return await next(s + ".ts", c); } catch {} }
      return next(s, c);
    }`),
);

// A browser's localStorage, for guestDraft.ts.
const store = new Map();
globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };

const G = await import("../src/lib/guestDraft.ts");
const F = await import("../src/lib/format.ts");

let failed = 0;
const check = (name, ok, got) => {
  if (ok) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}`, got === undefined ? "" : JSON.stringify(got));
  }
};
// What the editor keeps (CreateScreen's fromDraft): only the 20 categories and the 8 colours.
const kept = (d) => ({
  categories: d.categories.filter((c) => F.CATEGORIES.some((x) => x.name === c)),
  color: d.theme && F.THEME_COLORS.includes(d.theme.color) ? d.theme.color : null,
});

// GU-1. A guest draft saved before the change (old category names, an old colour), as the browser kept it, reloads
// with both under their new values.
store.set(
  "stack-guest-draft",
  JSON.stringify({
    v: 1,
    id: "0b0b0b0b-0000-4000-8000-000000000001",
    step: "review",
    savedAt: "2026-12-10T12:00:00Z",
    content: {
      title: "Old guest draft",
      sections: [{ label: "", lines: [{ id: "p1", text: "A pick", format: "num" }] }],
      categories: ["Entertainment & Culture", "Travel & Places"],
      theme: { emoji: "🎧", color: "oklch(84% 0.09 260)" },
    },
  }),
);
{
  const g = G.readGuestDraft();
  const d = G.guestToDraft(g);
  const k = kept(d);
  check(
    "GU-1. An old guest draft reloads with Film, TV & Audio and Travel, and Sky (#a9c7ff) for its colour, and the editor keeps them",
    d.categories.join() === "Film, TV & Audio,Travel" && d.theme?.color === "#a9c7ff" && d.theme?.emoji === "🎧" && k.categories.length === 2 && k.color === "#a9c7ff",
    { categories: d.categories, theme: d.theme, kept: k },
  );
}

// GU-2. Every old category and colour maps the way the migration does; new ones stay; unknown ones go; no repeats.
{
  const olds = ["Art & Design", "Technology", "Business & Money", "Learning", "Health & Wellness", "Food & Drink", "Travel & Places", "Style & Shopping", "Home & Living", "Entertainment & Culture", "Sports & Outdoors", "Games & Hobbies"];
  const want = ["Art & Design", "Science & Tech", "Business & Careers", "Education", "Health & Fitness", "Food & Drink", "Travel", "Fashion & Beauty", "Home", "Film, TV & Audio", "Sports", "Games"];
  const got = olds.map((c) => F.categories20([c])[0]);
  const colours = ["oklch(86% 0.13 85)", "oklch(84% 0.12 40)", "oklch(84% 0.09 260)", "oklch(85% 0.1 160)", "oklch(85% 0.1 340)", "oklch(88% 0.12 110)"].map(F.themeColor8);
  check(
    "GU-2. The 12 old categories map to their new names, the 6 old colours to their nearest of the 8; new values stay, unknown go, no repeats",
    got.join() === want.join() &&
      colours.join() === "#f6c45d,#ffb199,#a9c7ff,#8fe0b8,#ff9ecb,#dde07c" &&
      F.themeColor8("#c9b8ff") === "#c9b8ff" &&
      F.themeColor8("red") === null &&
      F.categories20(["Technology", "Science & Tech", "Nope"]).join() === "Science & Tech",
    { got, colours },
  );
}

// GU-3. A guest draft already on the new values reads back unchanged.
store.set(
  "stack-guest-draft",
  JSON.stringify({ v: 1, id: "0b0b0b0b-0000-4000-8000-000000000002", step: "build", savedAt: "", content: { title: "New", categories: ["Music"], theme: { emoji: "⚾🏈🏀", color: "#ff9ecb" } } }),
);
{
  const d = G.guestToDraft(G.readGuestDraft());
  check("GU-3. A draft on the new values reads back unchanged (Music, Sports' emoji, Pink)", d.categories.join() === "Music" && d.theme?.emoji === "⚾🏈🏀" && d.theme?.color === "#ff9ecb", { categories: d.categories, theme: d.theme });
}

if (failed) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall guest draft upgrade checks passed");
