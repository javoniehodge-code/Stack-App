// Unit checks for drafts kept in a browser (guest drafts): only the 20 categories, 20 emoji and 8 colours are kept.
// A draft from before them (old category names, an old colour) has its old categories dropped, and the editor gives it
// the first colour (Javonie, Dec 22: no old values anywhere). No network.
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

// GU-1. A guest draft saved before the 20 categories and 8 colours, as the browser kept it: its old categories are
// dropped and its old colour isn't one of the 8, so the editor starts it on Sunflower.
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
      categories: ["Entertainment & Culture", "Travel"],
      theme: { emoji: "🎧", color: "oklch(84% 0.09 260)" },
    },
  }),
);
{
  const d = G.guestToDraft(G.readGuestDraft());
  const k = kept(d);
  check(
    "GU-1. An old guest draft keeps only Travel, and its old colour isn't kept",
    d.categories.join() === "Travel" && d.theme?.emoji === "🎧" && k.categories.join() === "Travel" && k.color === null,
    { categories: d.categories, theme: d.theme, kept: k },
  );
}

// GU-2. Categories: the 20 in any letter case, no repeats, anything else dropped.
{
  const got = F.categories20(["music", "Music", "Technology", "Nope", "Travel"]);
  check("GU-2. Only the 20 categories, no repeats", got.join() === "Music,Travel", { got });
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
